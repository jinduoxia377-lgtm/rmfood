"""莱茵新闻 · 自动机器翻译（LLM）服务

职责边界很窄：**只负责「中文稿 → en/de 译文 payload」**，不碰数据库、不做发布。
落库、乐观锁、slug 唯一性、审计都留在 ``news_admin_service``，避免两处写库。

为什么要有这一层
----------------
新闻稿的机器翻译如果直接进公开页，事实/口径/法务风险都由读者承担。所以：

- 机器稿写入时带上 ``mt_provider / mt_model / mt_generated_at``；
- 只要 ``mt_reviewed_at`` 为空，``publish_translation`` 就 409；
- 人工校订后打 ``mt_reviewed_at / mt_reviewed_by``，才允许发布。

模型输出不可全信
----------------
LLM 会返回非 JSON、超长字段、丢掉链接。这里做三道防线：

1. ``_parse_json_object``：剥代码围栏、截取最外层花括号，失败重试一次；
2. ``_normalize``：按列宽截断、按上限裁剪列表、丢掉不合法的 FAQ/引用条目；
3. ``_lost_urls``：源文里的每个 http(s) 链接都必须在译文中出现，否则重试，
   仍缺失就报 422 —— 与其让读者点到 404，不如让编辑看到明确的报错。
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any
from urllib.parse import urlparse

from fastapi import HTTPException, status

from ..models.news import NewsArticle
from .llm_service import LLMMessage, llm_service

logger = logging.getLogger(__name__)

#: 目标语言 → 提示词里用的自然语言名
MT_LOCALE_NAMES: dict[str, str] = {"en": "English", "de": "German"}

#: 译文列宽（与 ``models/news.py`` 保持一致，超出即截断）
MT_LIMITS = {
    "title": 200,
    "subtitle": 300,
    "summary": 500,
    "seo_title": 200,
    "seo_description": 500,
    "geo_answer": 2000,
    "takeaway": 300,
    "entity": 100,
    "target_query": 200,
    "citation_title": 200,
    "faq_question": 300,
    "faq_answer": 1500,
}
MT_LIST_LIMITS = {"takeaways": 8, "faq": 10, "citations": 20, "entities": 20, "target_queries": 10}

#: 生成参数：翻译要稳定，不要创作
MT_TEMPERATURE = 0.2
MT_MAX_TOKENS = 8000
#: 单次上游超时（秒）；LLMService 自己有 read timeout，这里兜底整体
MT_DEADLINE_SECONDS = 120.0

#: 上游「凭证不可用」的特征：这类失败重试无用，必须换 Key
_CREDENTIAL_RE = re.compile(
    r"API 认证失败 \(401|API 权限被拒绝 \(403|invalid[ _-]?api[ _-]?key|token status is unavailable",
    re.IGNORECASE,
)


def _upstream_host() -> str:
    """取上游主机名用于错误文案。

    这段代码只在**报错路径**上跑：它自己再抛异常就会把 503 变成 500，
    让「凭证失效」这条最重要的运维信息彻底丢失。所以全程防御式读取。
    """
    try:
        base_url = getattr(getattr(llm_service, "config", None), "base_url", "") or ""
    except Exception:  # pragma: no cover - 只在配置对象异常时触发
        base_url = ""
    return urlparse(base_url).netloc or "上游服务"


def _upstream_failure(detail: str) -> tuple[str, int, str]:
    """把上游异常归类成可行动的 error_code。

    凭证失效（401/403）与上游抖动（5xx/超时）对使用者的含义完全不同：
    前者重试一万次也没用，必须换 Key；混在一个 502 里只会让人反复点按钮。
    """
    host = _upstream_host()
    if _CREDENTIAL_RE.search(detail or ""):
        return (
            "MT_CREDENTIAL_INVALID",
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"机器翻译不可用：{host} 拒绝了当前凭证（401/403），重试无效。"
            f"请更新 LLM Key 后重试。上游原文：{(detail or '')[:300]}",
        )
    return (
        "MT_UPSTREAM_ERROR",
        status.HTTP_502_BAD_GATEWAY,
        "机器翻译服务调用失败" + (f"：{detail[:300]}" if detail else ""),
    )

#: 源文链接提取（Markdown 图片/链接目标 + 裸 URL）
_URL_RE = re.compile(r"https?://[^\s)\]\"'<>]+", re.IGNORECASE)


def _error(code: str, message: str, status_code: int = status.HTTP_400_BAD_REQUEST) -> HTTPException:
    """与 ``news_admin_service.api_error`` 同构的错误体（避免循环导入故本地实现）。"""
    return HTTPException(status_code=status_code, detail={"error_code": code, "message": message})


# ══════════════════════════════════════════════════════════════════════════
# 提示词
# ══════════════════════════════════════════════════════════════════════════

_SYSTEM_PROMPT = """You are a professional translator for a Chinese food-science \
newsroom (RMFOOD / Rhein News). You translate Chinese editorial content into the \
target language for publication on a public website.

Hard rules:
1. Translate faithfully. Do NOT summarise, expand, embellish, or add facts.
2. Preserve the Markdown structure EXACTLY: heading levels, list markers, \
blockquotes, tables, bold/italic emphasis, and fenced code blocks.
3. Every URL (images and links) in the source MUST appear unchanged in the output. \
Never translate or rewrite a URL.
4. Keep proper nouns and product names in their conventional form; if there is no \
established translation, keep the original Chinese in Latin script or keep it as-is.
5. Numbers, units, dates, dosages and regulatory identifiers must be preserved \
exactly as written.
6. FIDELITY: if a field is ABSENT from the source JSON, return an empty value for it \
(null, or [] for lists). Never invent keywords, takeaways, FAQ entries, citations, \
entities or target queries that the source does not contain. A fabricated citation is \
a factual error, not a translation.
7. Output ONLY a single JSON object. No prose, no code fences, no commentary.

The JSON object must have exactly these keys (use null / [] when the source field \
is empty):
{
  "title": string,
  "subtitle": string | null,
  "summary": string | null,
  "content_markdown": string,
  "seo_title": string | null,
  "seo_description": string | null,
  "seo_keywords": string[],
  "geo_answer": string | null,
  "geo_takeaways": string[],
  "geo_faq": [{"question": string, "answer": string}],
  "geo_citations": [{"title": string, "url": string, "publisher": string | null}],
  "geo_entities": string[],
  "geo_target_queries": string[]
}

Length limits: title <= 200 chars, subtitle <= 300, summary <= 500, \
seo_title <= 200, seo_description <= 500, geo_answer <= 2000, \
at most 8 takeaways (each <= 300 chars), at most 10 FAQ items, \
at most 20 citations, at most 20 entities (each <= 100 chars), \
at most 10 target queries (each <= 200 chars)."""


def _build_user_prompt(locale: str, source: dict[str, Any], lost_urls: list[str] | None) -> str:
    language = MT_LOCALE_NAMES[locale]
    parts = [
        f"Target language: {language} ({locale}).",
        "Source fields (JSON). Translate every non-empty field:",
        json.dumps(source, ensure_ascii=False, indent=2),
    ]
    if lost_urls:
        parts.append(
            "IMPORTANT: your previous attempt dropped these URLs. "
            "They must appear verbatim in content_markdown:\n" + "\n".join(lost_urls)
        )
    parts.append("Return the JSON object now.")
    return "\n\n".join(parts)


# ══════════════════════════════════════════════════════════════════════════
# 解析与校验
# ══════════════════════════════════════════════════════════════════════════


def _parse_json_object(text: str) -> dict[str, Any] | None:
    """从模型输出里取出 JSON 对象；容忍代码围栏与前后废话。"""
    if not text:
        return None
    cleaned = text.strip()
    if cleaned.startswith("```"):
        # ```json ... ``` / ``` ... ```
        cleaned = re.sub(r"^```[a-zA-Z]*\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end <= start:
        return None
    candidate = cleaned[start : end + 1]
    try:
        parsed = json.loads(candidate)
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _clean_str(value: Any, limit: int) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        value = str(value)
    value = value.strip()
    if not value:
        return None
    return value[:limit]


def _clean_list(value: Any, limit: int, item_limit: int) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        text = _clean_str(item, item_limit)
        if text and text not in out:
            out.append(text)
        if len(out) >= limit:
            break
    return out


def _clean_faq(value: Any) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    out: list[dict[str, str]] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        question = _clean_str(item.get("question"), MT_LIMITS["faq_question"])
        answer = _clean_str(item.get("answer"), MT_LIMITS["faq_answer"])
        if question and answer:
            out.append({"question": question, "answer": answer})
        if len(out) >= MT_LIST_LIMITS["faq"]:
            break
    return out


def _clean_citations(
    value: Any, allowed_urls: frozenset[str] | None = None
) -> list[dict[str, str | None]]:
    if not isinstance(value, list):
        return []
    out: list[dict[str, str | None]] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        title = _clean_str(item.get("title"), MT_LIMITS["citation_title"])
        url = _clean_str(item.get("url"), 500)
        # 只收绝对 http(s)：前端会原样渲染成 <a href>，其它协议一律丢弃
        if not title or not url or not re.match(r"^https?://", url, re.IGNORECASE):
            continue
        # 引用来源必须是源文里那条链接本身：模型「顺手修正」URL 会让读者点到
        # 不存在的来源，比丢链接更隐蔽，所以直接丢弃而不是改写
        if allowed_urls is not None and url.rstrip("/") not in allowed_urls:
            logger.warning("[NewsMT] 丢弃模型改写的引用 URL: %s", url[:120])
            continue
        out.append({"title": title, "url": url, "publisher": _clean_str(item.get("publisher"), 120)})
        if len(out) >= MT_LIST_LIMITS["citations"]:
            break
    return out


#: 可选字段：源文没有就不产出（防止模型「补全」出不存在的关键词/引用）
_OPTIONAL_FIELDS = (
    "subtitle",
    "summary",
    "seo_title",
    "seo_description",
    "geo_answer",
    "seo_keywords",
    "geo_takeaways",
    "geo_faq",
    "geo_citations",
    "geo_entities",
    "geo_target_queries",
)


def _normalize(
    raw: dict[str, Any],
    *,
    source_keys: set[str],
    source_citation_urls: frozenset[str] | None = None,
) -> dict[str, Any]:
    """把模型输出裁剪成可落库的 payload；缺 title/正文直接报错。

    ``source_keys`` 是中文稿里真实存在的字段集合：只有源文有的字段才保留译文，
    其余一律置空。这是防「模型编造」的最后一道闸，而不是提示词里的一句请求。
    """
    title = _clean_str(raw.get("title"), MT_LIMITS["title"])
    content = raw.get("content_markdown")
    content = content.strip() if isinstance(content, str) else ""
    if not title:
        raise _error("MT_INVALID_OUTPUT", "机器翻译未返回标题，请重试或改用手工撰写")
    if not content:
        raise _error("MT_INVALID_OUTPUT", "机器翻译未返回正文，请重试或改用手工撰写")

    keep = {field for field in _OPTIONAL_FIELDS if field in source_keys}
    normalized = {
        "title": title,
        "subtitle": _clean_str(raw.get("subtitle"), MT_LIMITS["subtitle"]),
        "summary": _clean_str(raw.get("summary"), MT_LIMITS["summary"]),
        "content_markdown": content,
        "seo_title": _clean_str(raw.get("seo_title"), MT_LIMITS["seo_title"]),
        "seo_description": _clean_str(raw.get("seo_description"), MT_LIMITS["seo_description"]),
        "seo_keywords": _clean_list(raw.get("seo_keywords"), 20, 60),
        "geo_answer": _clean_str(raw.get("geo_answer"), MT_LIMITS["geo_answer"]),
        "geo_takeaways": _clean_list(
            raw.get("geo_takeaways"), MT_LIST_LIMITS["takeaways"], MT_LIMITS["takeaway"]
        ),
        "geo_faq": _clean_faq(raw.get("geo_faq")),
        "geo_citations": _clean_citations(raw.get("geo_citations"), source_citation_urls),
        "geo_entities": _clean_list(
            raw.get("geo_entities"), MT_LIST_LIMITS["entities"], MT_LIMITS["entity"]
        ),
        "geo_target_queries": _clean_list(
            raw.get("geo_target_queries"), MT_LIST_LIMITS["target_queries"], MT_LIMITS["target_query"]
        ),
    }
    for field in _OPTIONAL_FIELDS:
        if field not in keep:
            normalized[field] = [] if field in _LIST_FIELDS else None
    return normalized


#: 列表型可选字段（被裁掉时置 [] 而不是 None）
_LIST_FIELDS = frozenset(
    {"seo_keywords", "geo_takeaways", "geo_faq", "geo_citations", "geo_entities", "geo_target_queries"}
)


def _extract_urls(markdown: str | None) -> set[str]:
    if not markdown:
        return set()
    # 去掉句末常见的标点，避免 ".../a." 与 ".../a" 判成不同
    return {match.rstrip(".,;:!?)") for match in _URL_RE.findall(markdown)}


def _lost_urls(source_markdown: str | None, translated_markdown: str) -> list[str]:
    """源文里有、译文里没有的链接（保持源文顺序，便于提示词指出）。"""
    if not source_markdown:
        return []
    translated = _extract_urls(translated_markdown)
    missing: list[str] = []
    for url in _extract_urls(source_markdown):
        if url not in translated and url not in missing:
            missing.append(url)
    return missing


# ══════════════════════════════════════════════════════════════════════════
# 对外入口
# ══════════════════════════════════════════════════════════════════════════


def source_payload(article: NewsArticle) -> dict[str, Any]:
    """取中文稿里需要翻译的字段（空值不发给模型，省 token 也少干扰）。"""
    payload: dict[str, Any] = {
        "title": article.title or "",
        "content_markdown": article.content_markdown or "",
    }
    for field in ("subtitle", "summary", "seo_title", "seo_description", "geo_answer"):
        value = getattr(article, field, None)
        if isinstance(value, str) and value.strip():
            payload[field] = value.strip()
    for field in (
        "seo_keywords",
        "geo_takeaways",
        "geo_faq",
        "geo_citations",
        "geo_entities",
        "geo_target_queries",
    ):
        value = getattr(article, field, None)
        if isinstance(value, list) and value:
            payload[field] = value
    return payload


async def generate_translation(
    article: NewsArticle, locale: str
) -> tuple[dict[str, Any], dict[str, Any]]:
    """调 LLM 生成译文 payload。

    Returns:
        ``(payload, meta)``；``meta`` 含 provider / model / elapsed_ms / attempts。
        生成时间不在这里产出——落库时由 ``upsert_translation`` 取库时钟，避免两端时钟漂移。

    Raises:
        HTTPException: 503 未配置可用模型 / 502 上游失败 / 422 输出不可用。
    """
    if locale not in MT_LOCALE_NAMES:
        raise _error("MT_LOCALE_UNSUPPORTED", f"不支持的目标语言: {locale}")
    if not llm_service.is_available:
        raise _error(
            "MT_UNAVAILABLE",
            "当前环境未配置可用的机器翻译模型，请先在系统设置里配置 LLM",
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    source = source_payload(article)
    if not (source.get("title") and source.get("content_markdown", "").strip()):
        raise _error("MT_SOURCE_EMPTY", "中文稿标题或正文为空，无法机器翻译")

    started = time.perf_counter()
    # 源文引用里的 URL 白名单：模型不得「修正」来源链接
    source_citation_urls = frozenset(
        str(item.get("url")).strip().rstrip("/")
        for item in (source.get("geo_citations") or [])
        if isinstance(item, dict) and str(item.get("url") or "").strip()
    )
    lost: list[str] = []
    payload: dict[str, Any] | None = None
    response = None
    attempts = 0
    invalid_output = False

    # 最多两次：第一次直接翻；若链接丢失，带上缺失清单再要一次
    for attempt in range(2):
        attempts = attempt + 1
        # 每轮重置：否则「第二轮返回非法 JSON」会被误报成丢链接
        lost = []
        invalid_output = False
        messages = [
            LLMMessage(role="system", content=_SYSTEM_PROMPT),
            LLMMessage(role="user", content=_build_user_prompt(locale, source, lost or None)),
        ]
        try:
            # 整体截止：LLM 客户端自己的超时未必覆盖「连上了但一直不吐字」的情况
            response = await asyncio.wait_for(
                llm_service.chat(
                    messages,
                    temperature=MT_TEMPERATURE,
                    max_tokens=MT_MAX_TOKENS,
                ),
                timeout=MT_DEADLINE_SECONDS,
            )
        except asyncio.TimeoutError as exc:
            logger.warning(
                "[NewsMT] 上游超时 locale=%s attempt=%d（>%.0fs）",
                locale,
                attempt + 1,
                MT_DEADLINE_SECONDS,
            )
            raise _error(
                "MT_UPSTREAM_ERROR",
                f"机器翻译超时（超过 {int(MT_DEADLINE_SECONDS)} 秒无响应），请稍后重试",
                status.HTTP_502_BAD_GATEWAY,
            ) from exc
        except Exception as exc:  # 网络/鉴权/限流都归到这里，统一 502
            detail = str(exc).strip()
            logger.warning(
                "[NewsMT] 上游调用失败 locale=%s attempt=%d: %s: %s",
                locale,
                attempt + 1,
                type(exc).__name__,
                detail,
            )
            # 把上游原文带给调用方：区分「凭证失效」和「我们写错了」对运维是决定性信息
            code, http_status, message = _upstream_failure(detail)
            raise _error(code, message, http_status) from exc

        raw = _parse_json_object(response.content or "")
        if raw is None:
            invalid_output = True
            logger.warning("[NewsMT] 第 %d 次输出不是合法 JSON", attempt + 1)
            continue

        payload = _normalize(
            raw,
            source_keys=set(source),
            source_citation_urls=source_citation_urls or None,
        )
        lost = _lost_urls(source.get("content_markdown"), payload["content_markdown"])
        if not lost:
            break
        logger.warning("[NewsMT] 第 %d 次丢了 %d 个链接: %s", attempt + 1, len(lost), lost)
        payload = None

    if payload is None:
        if lost and not invalid_output:
            raise _error(
                "MT_LINK_LOST",
                "机器翻译丢掉了源文中的链接，已中止（避免公开页出现坏链）：" + ", ".join(lost[:5]),
                status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        raise _error(
            "MT_INVALID_OUTPUT",
            "机器翻译返回的内容不是合法 JSON，请重试",
            status.HTTP_422_UNPROCESSABLE_ENTITY,
        )

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    meta = {
        "mt_provider": (response.provider if response else "") or llm_service.config.provider,
        "mt_model": (response.model if response else "") or llm_service.config.model,
        "elapsed_ms": elapsed_ms,
        "attempts": attempts,
    }
    logger.info(
        "[NewsMT] 生成成功 article=%s locale=%s model=%s %dms",
        getattr(article, "id", "?"),
        locale,
        meta["mt_model"],
        elapsed_ms,
    )
    return payload, meta
