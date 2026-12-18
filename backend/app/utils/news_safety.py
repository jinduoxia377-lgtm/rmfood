"""莱茵新闻纯函数工具（slug / Markdown 安全 / plain_text / 阅读时长）

全部为**无 I/O、无 DB、无框架依赖**的纯函数，便于单测与在服务层/脚本中复用。
安全契约见 ``docs/news/03-backend.md`` §6.1：
正文只存 Markdown、服务端不渲染 HTML；写入时拒绝危险片段（XSS 面收口）。

裁决 D8（``docs/news/00-方案总览.md`` §4）：MVP 用 Markdown 源 + 前端
``MarkdownRenderer`` 渲染（零依赖、无 ``dangerouslySetInnerHTML``），后端只做
危险片段校验，不做 HTML 输出。
"""
from __future__ import annotations

import math
import re
import secrets
from datetime import datetime, timezone

# ── slug ────────────────────────────────────────────────────────────────
# 03-backend.md §1.4：中文 → 拼音 → 小写 → 非 [a-z0-9] 折叠为 - → 去首尾 → 截断 80
_SLUG_MAX_LEN = 80
_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_NON_SLUG_RE = re.compile(r"[^a-z0-9]+")
_MULTI_DASH_RE = re.compile(r"-{2,}")


def slugify_title(title: str | None) -> str:
    """把标题转成 URL slug（中文用拼音）。

    空标题/无可用 ASCII 字符时回退 ``news-{yyyymmdd}-{6位随机}``（§1.4）。
    """
    raw = (title or "").strip()
    if raw:
        from pypinyin import lazy_pinyin

        # errors="default"：非中文原样保留，交给后续 ASCII 折叠
        joined = "-".join(lazy_pinyin(raw, errors="default")).lower()
        candidate = _NON_SLUG_RE.sub("-", joined)
        candidate = _MULTI_DASH_RE.sub("-", candidate).strip("-")[:_SLUG_MAX_LEN].strip("-")
        if candidate:
            return candidate
    return f"news-{datetime.now(timezone.utc):%Y%m%d}-{secrets.token_hex(3)}"


def is_valid_slug(slug: str | None) -> bool:
    """显式传入的 slug 是否合法（``^[a-z0-9]+(?:-[a-z0-9]+)*$``，≤80）。"""
    if not slug or len(slug) > _SLUG_MAX_LEN:
        return False
    return bool(_SLUG_RE.match(slug))


def with_suffix(slug: str, index: int) -> str:
    """自动去重后缀：``base-2`` / ``base-3`` …（保持 ≤80）。"""
    suffix = f"-{index}"
    return f"{slug[: _SLUG_MAX_LEN - len(suffix)].rstrip('-')}{suffix}"


# ── Markdown → 纯文本 ────────────────────────────────────────────────────
_FENCED_CODE_RE = re.compile(r"```.*?```", re.DOTALL)
_INLINE_CODE_RE = re.compile(r"`([^`]*)`")
_IMAGE_RE = re.compile(r"!\[([^\]]*)\]\([^)]*\)")
_LINK_RE = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s*", re.MULTILINE)
_BLOCKQUOTE_RE = re.compile(r"^\s{0,3}>\s?", re.MULTILINE)
_LIST_MARKER_RE = re.compile(r"^\s*(?:[-*+]|\d+\.)\s+", re.MULTILINE)
_EMPHASIS_RE = re.compile(r"[*_~]{1,3}")
_TABLE_SEP_RE = re.compile(r"^\s*\|?[\s:|-]+\|?\s*$", re.MULTILINE)
_WS_RE = re.compile(r"[ \t\u3000]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{2,}")


def strip_markdown(markdown: str | None) -> str:
    """Markdown → 纯文本（供 ``plain_text`` 搜索列与字数统计）。

    只做保守剥离：不追求 CommonMark 完整性，但要保证「不含标签、无残留标记」。
    """
    text = markdown or ""
    if not text.strip():
        return ""
    text = _FENCED_CODE_RE.sub(" ", text)
    text = _INLINE_CODE_RE.sub(r"\1", text)
    text = _IMAGE_RE.sub(r"\1", text)
    text = _LINK_RE.sub(r"\1", text)
    text = _TABLE_SEP_RE.sub(" ", text)
    text = _HTML_TAG_RE.sub(" ", text)
    text = _HEADING_RE.sub("", text)
    text = _BLOCKQUOTE_RE.sub("", text)
    text = _LIST_MARKER_RE.sub("", text)
    text = _EMPHASIS_RE.sub("", text)
    text = text.replace("|", " ")
    text = _WS_RE.sub(" ", text)
    text = _MULTI_NEWLINE_RE.sub("\n", text)
    return text.strip()


_CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
_LATIN_WORD_RE = re.compile(r"[A-Za-z0-9]+(?:['\-][A-Za-z0-9]+)*")


def count_words(text: str | None) -> int:
    """字数/词数：中日韩字符逐字计，其余按空白分词计（01 §4.4.2）。"""
    if not text:
        return 0
    return len(_CJK_RE.findall(text)) + len(_LATIN_WORD_RE.findall(text))


def reading_minutes(word_count: int | None, *, words_per_minute: int = 300) -> int:
    """阅读时长（分钟，向上取整，最少 1 分钟）。中文基准 300 字/分钟（01 §4.4.2）。"""
    try:
        count = int(word_count or 0)
    except (TypeError, ValueError):
        count = 0
    if count <= 0:
        return 1
    return max(1, math.ceil(count / max(1, words_per_minute)))


def build_plain_text(markdown: str | None) -> str:
    """``content_markdown`` → ``plain_text``（服务端生成，不接受客户端传入，§6.1）。"""
    return strip_markdown(markdown)


# ── 危险片段校验（XSS 面收口）────────────────────────────────────────────
# 03-backend.md §6.1 明确要求拒绝：</script、<iframe、<object、<embed、javascript:、
# data:text/html；01-product.md §4.6 追加「不允许原始 HTML（style/form/on* 事件）」。
UNSAFE_MARKDOWN_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("script_tag", re.compile(r"<\s*/?\s*script", re.IGNORECASE)),
    ("iframe_tag", re.compile(r"<\s*/?\s*iframe", re.IGNORECASE)),
    ("object_tag", re.compile(r"<\s*/?\s*object", re.IGNORECASE)),
    ("embed_tag", re.compile(r"<\s*/?\s*embed", re.IGNORECASE)),
    ("style_tag", re.compile(r"<\s*/?\s*style", re.IGNORECASE)),
    ("form_tag", re.compile(r"<\s*/?\s*form", re.IGNORECASE)),
    ("javascript_scheme", re.compile(r"javascript\s*:", re.IGNORECASE)),
    ("data_text_html", re.compile(r"data\s*:\s*text/html", re.IGNORECASE)),
    ("inline_event_handler", re.compile(r"<[^>]*\son[a-z]+\s*=", re.IGNORECASE)),
)


def find_unsafe_markdown(markdown: str | None) -> list[str]:
    """返回命中的危险片段名列表（空列表 = 安全）。"""
    text = markdown or ""
    if not text:
        return []
    return [name for name, pattern in UNSAFE_MARKDOWN_PATTERNS if pattern.search(text)]


def is_safe_markdown(markdown: str | None) -> bool:
    return not find_unsafe_markdown(markdown)


def assert_safe_markdown(markdown: str | None) -> None:
    """写入前校验；命中危险片段抛 ``ValueError``（上层转 400 ``UNSAFE_CONTENT``）。"""
    violations = find_unsafe_markdown(markdown)
    if violations:
        raise ValueError(f"正文包含不允许的片段: {', '.join(violations)}")


__all__ = [
    "UNSAFE_MARKDOWN_PATTERNS",
    "assert_safe_markdown",
    "build_plain_text",
    "count_words",
    "find_unsafe_markdown",
    "is_safe_markdown",
    "is_valid_slug",
    "reading_minutes",
    "slugify_title",
    "strip_markdown",
    "with_suffix",
]
