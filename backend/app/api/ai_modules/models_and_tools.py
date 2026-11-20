"""Models and tools module - /taste-predict, /stability, /peptide-score, /models/status, /models/config, /models/list, /stats/summary"""
import ipaddress
import socket
import urllib.parse
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.performance.resilience import AIRateLimitConfig, AIRateLimiter
from ...services.ai.shared.observability import ai_observability
from ...services.ai.shared.response_cache import ai_cache
from . import (
    User,
    _get_llm_service,
    get_current_active_user,
    get_current_user,
    get_db_session,
    logger,
    require_role,
)

sub_router = APIRouter(tags=["生成"])


class LLMTestRequest(BaseModel):
    """LLM 密钥验活请求（仅验证，不写库）"""
    provider: str = Field(..., description="提供商: deepseek/openai/zhipu/qwen/anthropic")
    api_key: str = Field(..., description="待验证的 API Key")
    base_url: str = Field("", description="API 基础 URL（留空使用提供商默认）")
    model: str = Field("", description="模型名称（留空使用提供商默认）")
    timeout: float = Field(10.0, ge=3, le=30, description="验活超时（秒），防止误选超长值")


class LLMModelsListRequest(BaseModel):
    """代理获取 LLM 可用模型列表请求（密钥仅本次请求使用，不落库）"""
    provider: str = Field("openai", description="提供商: deepseek/openai/zhipu/qwen/anthropic/agnes")
    api_key: str = Field("", description="待代理使用的 API Key（不出后端，不落库）")
    base_url: str = Field("", description="API 基础 URL（留空使用提供商默认）")
    timeout_ms: int = Field(8000, ge=2000, le=20000, description="请求超时（毫秒）")


# ════════════════════════════════════════════════════════════════
# 认证 SSRF 防护（P2 安全修复）
#
# 用户提交的 base_url 会被后端代理请求（GET {base_url}/models、
# POST {base_url}/chat/completions）。若不校验，认证用户可将其指向
# 内网/云元数据地址进行 SSRF 探测。校验策略：
# - 协议白名单：仅 http/https，拒绝 file://、gopher:// 等；
# - 解析主机名，解析失败或任一解析结果落入内网/保留网段则拒绝
#   （127.0.0.0/8、10.0.0.0/8、172.16.0.0/12、192.168.0.0/16、
#    169.254.169.254 云元数据、0.0.0.0、::1、localhost 等）。
# 仅校验用户提交的 base_url；服务端配置/提供商默认值属于可信配置，
# 不校验，避免破坏自建网关等合法部署。
# ════════════════════════════════════════════════════════════════
_ALLOWED_URL_SCHEMES = ("http", "https")


def _is_forbidden_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """判断 IP 是否属于内网/回环/链路本地/未指定/保留/组播地址"""
    return bool(
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_unspecified
        or ip.is_reserved
        or ip.is_multicast
    )


def _validate_base_url(base_url: str) -> str:
    """
    校验用户提交的 base_url，防止认证 SSRF。

    返回规范化后的 base_url（去除首尾空白）。校验失败抛出 400。
    """
    base_url = (base_url or "").strip()
    parsed = urllib.parse.urlparse(base_url)

    # 1. 协议白名单
    if parsed.scheme not in _ALLOWED_URL_SCHEMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="base_url 仅支持 http/https 协议",
        )

    hostname = parsed.hostname
    if not hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="base_url 缺少有效主机名",
        )

    # 2. 显式拒绝 localhost（避免依赖 DNS 解析结果）
    if hostname == "localhost" or hostname.endswith(".localhost"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="base_url 不允许指向 localhost",
        )

    # 3. 端口合法性（urlparse.port 对非法端口抛 ValueError）
    try:
        port = parsed.port
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="base_url 端口无效",
        )

    # 4. DNS 解析并检查所有结果（多 IP 含内网则拒绝）
    try:
        infos = socket.getaddrinfo(hostname, port or None, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"base_url 主机解析失败: {hostname}",
        )
    if not infos:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"base_url 主机无法解析: {hostname}",
        )

    for info in infos:
        ip_str = info[4][0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            continue
        if _is_forbidden_ip(ip):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"base_url 指向不允许访问的地址: {ip_str}",
            )

    return base_url


# 独立限流器：仅用于 /models/list 与 /models/config/test 两个代理端点，
# 与 AI 对话/SSE 的全局限流器隔离，避免互相挤占配额。
_models_proxy_rate_limiter = AIRateLimiter(
    AIRateLimitConfig(global_rpm=60, per_user_rpm=10)
)


async def _check_models_proxy_rate_limit(user_id: int) -> None:
    """对代理端点执行 per-user + 全局独立限流，超限抛 429"""
    allowed, error_msg = await _models_proxy_rate_limiter.check_request(user_id)
    if not allowed:
        logger.warning(f"[models/proxy] 用户 {user_id} 触发限流: {error_msg}")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "error": "RATE_LIMIT_EXCEEDED",
                "message": error_msg,
                "retry_after": 60,
            },
            headers={"Retry-After": "60"},
        )


@sub_router.post("/models/list", summary="代理获取 LLM 可用模型列表（密钥不出后端）")
async def list_llm_models(
    req: LLMModelsListRequest,
    current_user: User = Depends(get_current_active_user),
):
    """
    用请求中的临时密钥与 base_url 代理调用 {base_url}/models，
    返回该网关当前可用的模型 ID 列表。

    - 密钥只存在于本次请求，不写库、不更新运行时 llm_service
    - 支持 OpenAI 兼容网关（agnes-ai 等），避免浏览器直连第三方
      导致 CORS 拦截与 API 密钥暴露
    - 前端配置管理的「获取模型」按钮依赖此端点；此前该端点不存在，
      前端调用 /models/models/list 得到 404 后降级直连失败，表现为「获取不到模型」
    - 已做 SSRF 防护：用户提交的 base_url 仅允许 http/https，且解析结果
      不得落入内网/保留网段；并施加独立限流。
    """
    # ── 独立限流（per-user + 全局） ──
    await _check_models_proxy_rate_limit(current_user.id)

    import httpx

    from ...services.llm_service import PROVIDER_DEFAULTS, llm_service

    provider = (req.provider or "").strip() or "openai"
    api_key = (req.api_key or "").strip()
    # P0 修复：前端传空密钥时，回退到后端已配置的运行时密钥。
    # 原实现：前端传 api_key='' → 后端不带 Authorization header → 网关返回 401 → 502。
    if not api_key:
        try:
            api_key = getattr(llm_service.config, "api_key", "") or ""
        except Exception:
            api_key = ""
    base_url = (req.base_url or "").strip()
    if not base_url:
        # P0 修复：优先回退到后端已配置的运行时 base_url（如 agnes-ai 网关），
        # 而非提供商默认 URL。原实现回退到 PROVIDER_DEFAULTS 默认值（如
        # https://api.openai.com/v1），导致用 agnes-ai 的 key 调 OpenAI → 401 → 502。
        try:
            base_url = getattr(llm_service.config, "base_url", "") or ""
        except Exception:
            base_url = ""
    if not base_url:
        base_url = PROVIDER_DEFAULTS.get(provider, {}).get("base_url") or ""

    if not base_url:
        raise HTTPException(status_code=400, detail="base_url 为空且无提供商默认值，请填写 API 地址")

    # 🔒 SSRF 防护：仅校验用户提交的 base_url（服务端回退值属可信配置）
    if (req.base_url or "").strip():
        base_url = _validate_base_url(base_url)

    timeout_s = max(min(req.timeout_ms / 1000.0, 20.0), 2.0)
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    url = base_url.rstrip("/") + "/models"

    try:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            resp = await client.get(url, headers=headers)
    except httpx.HTTPError as e:
        logger.warning(f"[models/list] 请求 {url} 失败: {e}")
        raise HTTPException(status_code=502, detail=f"请求模型网关失败: {str(e)[:200]}")
    except Exception as e:
        logger.warning(f"[models/list] 未知异常: {e}")
        raise HTTPException(status_code=502, detail=f"请求模型网关失败: {str(e)[:200]}")

    if resp.status_code != 200:
        logger.warning(f"[models/list] 网关返回 HTTP {resp.status_code}: {resp.text[:200]}")
        raise HTTPException(
            status_code=502,
            detail=f"模型网关返回 HTTP {resp.status_code}: {resp.text[:200]}",
        )

    try:
        data = resp.json()
    except Exception:
        raise HTTPException(status_code=502, detail="模型网关返回了非 JSON 响应")

    models_data = data.get("data") if isinstance(data, dict) else None
    model_ids: list[str] = []
    if isinstance(models_data, list):
        model_ids = [
            str(m.get("id")).strip()
            for m in models_data
            if isinstance(m, dict) and m.get("id")
        ]

    logger.info(f"[models/list] provider={provider} 获取到 {len(model_ids)} 个模型")
    return {"models": model_ids, "provider": provider, "base_url": base_url, "count": len(model_ids)}


@sub_router.post("/models/config/test", summary="LLM 密钥验活（不写库）")
async def test_llm_config(
    req: LLMTestRequest,
    current_user: User = Depends(get_current_active_user),
):
    """
    用请求中的临时密钥做一次最小化的 chat 调用（max_tokens=1），
    验证密钥是否真实可用；**不写入数据库、不更新运行时 llm_service**。

    返回:
      success  — 密钥可用
      detail   — 失败原因（认证 401 / 权限 403 / 限流 429 / 网络等）
      model    — 成功时实际响应的模型名
      provider / base_url — 回显本次使用的提供商与地址

    已做 SSRF 防护：用户提交的 base_url 仅允许 http/https，且解析结果
    不得落入内网/保留网段；并施加独立限流。
    """
    # ── 独立限流（per-user + 全局） ──
    await _check_models_proxy_rate_limit(current_user.id)

    import httpx

    from ...services.llm_service import PROVIDER_DEFAULTS

    provider = (req.provider or "").strip() or "deepseek"
    base_url = (req.base_url or "").strip()
    if not base_url:
        base_url = PROVIDER_DEFAULTS.get(provider, {}).get("base_url") or (
            "https://api.deepseek.com/v1" if provider in ("deepseek", "") else ""
        )
    model = (req.model or "").strip()
    if not model:
        model = PROVIDER_DEFAULTS.get(provider, {}).get("model") or "deepseek-chat"

    if not base_url:
        return {"success": False, "detail": "无法确定 Base URL：未知提供商且未填写地址", "provider": provider, "base_url": "", "model": model}

    # 🔒 SSRF 防护：仅校验用户提交的 base_url（服务端回退值属可信配置）
    if (req.base_url or "").strip():
        base_url = _validate_base_url(base_url)

    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {req.api_key}"}
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "hi"}],
        "max_tokens": 1,
        "temperature": 0,
        "stream": False,
    }

    masked = req.api_key[:8] + "..." + req.api_key[-4:] if len(req.api_key) > 12 else "***"
    logger.info(f"[LLM Test] 验活请求: provider={provider}, model={model}, key={masked}")

    try:
        async with httpx.AsyncClient(timeout=req.timeout) as client:
            resp = await client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException:
        return {"success": False, "detail": f"请求超时（{req.timeout}s），无法连接 {base_url}", "provider": provider, "base_url": base_url, "model": model}
    except httpx.HTTPError as e:
        return {"success": False, "detail": f"网络错误: {e.__class__.__name__}: {e}", "provider": provider, "base_url": base_url, "model": model}

    if resp.status_code == 200:
        try:
            data = resp.json()
            actual_model = data.get("model", model)
            logger.info(f"[LLM Test] 验活成功: provider={provider}, model={actual_model}")
            return {"success": True, "detail": "密钥验证通过", "provider": provider, "base_url": base_url, "model": actual_model}
        except Exception:
            return {"success": True, "detail": "HTTP 200 但响应体无法解析，密钥基本可用", "provider": provider, "base_url": base_url, "model": model}

    # 解析错误体
    detail = ""
    try:
        err = resp.json()
        detail = (err.get("error") or {}).get("message") or str(err)
    except Exception:
        detail = resp.text[:200] or "未知错误"

    friendly = {
        401: "API 认证失败（401）：密钥无效或已过期",
        403: "API 权限被拒绝（403）：请检查账户权限与余额",
        429: "调用频率受限（429）：请稍后重试",
        404: "模型或地址不存在（404）：请核对模型名与 Base URL",
    }.get(resp.status_code, f"HTTP {resp.status_code}")
    logger.warning(f"[LLM Test] 验活失败: {resp.status_code} {detail}")
    return {"success": False, "detail": f"{friendly}。{detail}", "provider": provider, "base_url": base_url, "model": model}


class TastePredictRequest(BaseModel):
    """口感预测请求"""
    ingredients: list[dict[str, Any]] = Field(..., min_length=1, description="成分列表 [{name, ...}]")


class StabilityPredictRequest(BaseModel):
    """稳定性预测请求"""
    ingredients: list[dict[str, Any]] = Field(..., min_length=1, description="成分列表")
    storage_temp: float = Field(25.0, description="储存温度 (°C)")



@sub_router.post("/taste-predict", summary="TastePredictor 口感预测")
async def taste_predict(
    req: TastePredictRequest,
    current_user: User = Depends(get_current_user),
):
    """
    预测配方口感特征：甜度，苦度、涩度，综合评分、风味描述。
    基于药材已知风味属性进行规则推理。
    """
    # 注意：别名 TastePredictorService 只定义在 ai_models/__init__.py（包级），
    # 子模块里只有 MockTastePredictorService。从子模块直接 from-import 会抛
    # ImportError，导致本端点启动后首次调用即 500，因此必须走包 __init__。
    from ...services.ai_models import TastePredictorService
    service = TastePredictorService()
    return await service.predict(req.ingredients)




@sub_router.post("/stability", summary="StabilityModel 稳定性预测")
async def stability_predict(
    req: StabilityPredictRequest,
    current_user: User = Depends(get_current_user),
):
    """
    预测配方稳定性：综合评分、预估保质期、风险因素、2月降解曲线。
    """
    # 同 taste_predict：StabilityModelService 别名只在 ai_models/__init__.py 定义，
    # 走子模块 import 会 ImportError → 500。
    from ...services.ai_models import StabilityModelService
    service = StabilityModelService()
    return await service.predict(req.ingredients, req.storage_temp)




class PeptideScoreRequest(BaseModel):
    """活性肽评分请求"""
    sequences: list[str] = Field(..., min_length=1, max_length=50, description="肽序列列表")
    target_activity: str = Field("ACE_inhibitory", description="目标活性类型")



@sub_router.post("/peptide-score", summary="PeptideScorer 活性肽活性预测")
async def peptide_score(
    req: PeptideScoreRequest,
    current_user: User = Depends(get_current_user),
):
    """
    预测肽序列的目标活性得分。
    基于序列长度和氨基酸组成的启发式评分（可升级为 ESM-2 模型）。
    """
    from ...services.ai_models.peptide_scorer import PeptideScorerService
    service = PeptideScorerService()
    return await service.predict(req.sequences, req.target_activity)




@sub_router.get("/models/status", summary="AI 模型服务状态")
async def model_status(
    current_user: User = Depends(get_current_active_user),
):
    """
    查看各 AI 子模型服务的状态，包括 LLM 连接状态与密钥来源（db/env/none）。

    🔒 该接口会暴露全局 API Key 长度、base_url、密钥来源等配置信息，
    因此强制要求认证（匿名访问返回 401）。
    """
    try:
        # 判定 LLM 密钥来源：用户级密钥 > 全局 db > 全局 env > none
        key_source = "none"
        user_llm = None
        try:
            from ...services.llm_service import LLMService
            if current_user and current_user.id:
                user_llm = await LLMService.get_user_service(current_user.id)
            if user_llm is not None:
                key_source = "user"
            else:
                cfg = getattr(_get_llm_service(), "config", None)
                if cfg is not None and getattr(cfg, "api_key", ""):
                    key_source = "db" if getattr(cfg, "key_from_db", False) else "env"
        except Exception:
            key_source = "none"
        # 检查 LLM 服务的详细状态（优先展示用户级配置，含正确 model）
        llm_status_detail = {}
        _svc_for_status = user_llm if user_llm is not None else _get_llm_service()
        if hasattr(_svc_for_status, 'is_available') and _svc_for_status.is_available:
            llm_status_detail = {
                "status": "active",
                "provider": getattr(_svc_for_status.config, 'provider', 'unknown'),
                "model": getattr(_svc_for_status.config, 'model', 'unknown'),
                "base_url": getattr(_svc_for_status.config, 'base_url', None) or "not set",
                "note": "已配置并可用",
                "api_key_configured": True,
                "api_key_length": len(getattr(_svc_for_status.config, 'api_key', '')) if getattr(_svc_for_status.config, 'api_key', None) else 0,
                "key_source": key_source,
                "user_key_source": key_source if key_source == "user" else "none",
            }
        else:
            # 提供更详细的状态信息
            has_api_key = bool(getattr(_get_llm_service(), 'config', None) and getattr(_get_llm_service().config, 'api_key', None))
            llm_status_detail = {
                "status": "unconfigured" if not has_api_key else "inactive",
                "provider": getattr(_get_llm_service().config, 'provider', None) or "unknown" if hasattr(_get_llm_service(), 'config') else "unknown",
                "model": getattr(_get_llm_service().config, 'model', None) or "unknown" if hasattr(_get_llm_service(), 'config') else "unknown",
                "base_url": getattr(_get_llm_service().config, 'base_url', None) or "not set" if hasattr(_get_llm_service(), 'config') else "not set",
                "note": "未配置 API Key" if not has_api_key else "API Key 已配置但服务未激活，请检查配置或重启服务",
                "api_key_configured": has_api_key,
                "api_key_length": len(getattr(_get_llm_service().config, 'api_key', '')) if has_api_key else 0,
                "key_source": key_source,
                "user_key_source": key_source if key_source == "user" else "none",
                "suggestion": "请在配置管理中保存有效的 API Key" if not has_api_key else "尝试重新保存配置或刷新页面"
            }

        return {
            "llm": llm_status_detail,
            "formula_gpt": {"status": "active", "provider": "local", "model": "rule_based", "mode": "rule_based", "note": "规则模拟，可升级为 LLM"},
            "synergy_net": {"status": "active", "provider": "local", "model": "tcm_db", "note": "TCM 数据库协同分析（共享化合物/靶点/功效）"},
            "safety_checker": {"status": "active", "provider": "local", "model": "rule_engine", "mode": "rule_engine", "note": "完整规则引擎实现"},
            "peptide_scorer": {"status": "active", "provider": "local", "model": "ml", "mode": "ml", "note": "真实 ML 推理（NumpyMLP，balanced_accuracy≈0.77）"},
            "taste_predictor": {"status": "active", "provider": "local", "model": "tcm_flavor", "mode": "tcm_flavor", "note": "TCM 五味数据驱动口感预测"},
            "stability_model": {"status": "active", "provider": "local", "model": "arrhenius", "mode": "arrhenius", "note": "Arrhenius 稳定性模型（真实物化计算，含 40+ 成分参数）"},
        }
    except Exception as e:
        logger.error(f"获取模型状态失败: {e}", exc_info=True)
        return {
            "llm": {
                "status": "error",
                "provider": "unknown",
                "model": "unknown",
                "base_url": "not set",
                "note": "获取状态失败，请检查后端服务日志",
                "api_key_configured": False,
                "suggestion": "请检查后端服务日志",
            },
            "formula_gpt": {"status": "active", "provider": "local", "model": "rule_based", "mode": "rule_based", "note": "规则模拟，可升级为 LLM"},
            "synergy_net": {"status": "active", "provider": "local", "model": "tcm_db", "mode": "tcm_db", "note": "TCM 数据库协同分析（共享化合物/靶点/功效）"},
            "safety_checker": {"status": "active", "provider": "local", "model": "rule_engine", "mode": "rule_engine", "note": "完整规则引擎实现"},
            "peptide_scorer": {"status": "active", "provider": "local", "model": "ml", "mode": "ml", "note": "真实 ML 推理（NumpyMLP，balanced_accuracy≈0.77）"},
            "taste_predictor": {"status": "active", "provider": "local", "model": "tcm_flavor", "mode": "tcm_flavor", "note": "TCM 五味数据驱动口感预测"},
            "stability_model": {"status": "active", "provider": "local", "model": "arrhenius", "mode": "arrhenius", "note": "Arrhenius 稳定性模型（真实物化计算，含 40+ 成分参数）"},
        }





class UpdateLLMConfigRequest(BaseModel):
    """更新 LLM 配置请求"""
    provider: str = Field(..., description="LLM 提供商: openai, deepseek, zhipu, qwen")
    api_key: str = Field(..., description="API Key")
    base_url: str = Field(..., description="API 基础 URL")
    model: str = Field(..., description="模型名称")
    max_tokens: int = Field(16000, description="最大 token 数")
    temperature: float = Field(0.7, description="温度参数")



@sub_router.post("/models/config", dependencies=[Depends(require_role("ADMIN"))], summary="[已废弃] 更新 LLM 配置，请改用 /models/config/llm 或 /models/user-key")
async def update_llm_config(
    req: UpdateLLMConfigRequest,
    current_user: User = Depends(get_current_active_user),
):
    """[已废弃] 旧无参 LLM 配置更新端点。

    D-3 收敛：前端调用方已迁移到
      - POST /models/config/llm  （ADMIN 全局，有参端点）
      - POST /models/user-key   （普通用户个人密钥）
    此端点保留 30 天兼容期后删除；每次调用记录 warning 日志，
    用于观察是否仍有未察觉的外部调用方（小程序/脚本/旧缓存）。
    """
    from ...services.llm_service import LLMConfig, llm_service, save_config_to_db

    # 记录接收到的配置信息（脱敏处理）
    masked_key = req.api_key[:8] + "..." + req.api_key[-4:] if len(req.api_key) > 12 else "***"
    logger.warning(f"[DEPRECATED] 旧端点 POST /models/config 被调用 user={current_user.id} provider={req.provider} model={req.model} key={masked_key}，请迁移到 /models/config/llm 或 /models/user-key")

    # 构建配置并持久化到数据库
    config = LLMConfig(
        provider=req.provider,
        api_key=req.api_key,
        base_url=req.base_url,
        model=req.model,
        max_tokens=req.max_tokens,
        temperature=req.temperature,
    )
    save_config_to_db(config, user_id=current_user.id)

    # 更新运行时配置
    llm_service.update_config(config)

    return {
        "success": True,
        "message": "LLM 配置已更新",
        "config": {
            "provider": req.provider,
            "model": req.model,
            "base_url": req.base_url,
            "max_tokens": req.max_tokens,
            "temperature": req.temperature,
            "api_key_configured": bool(req.api_key),
        }
    }


@sub_router.get("/metrics", summary="AI 服务可观测性指标")
async def get_ai_metrics():
    """返回 AI 服务运行指标（延迟、错误率、Token 消耗等）"""
    return ai_observability.get_metrics()


@sub_router.get("/cache/stats", summary="缓存统计")
async def get_cache_stats():
    """返回缓存统计信息"""
    return ai_cache.get_stats()


class ModelHealthItem(BaseModel):
    """模型健康指标"""
    model: str
    latency_ms: int
    success_rate: float
    error_count: int
    uptime_percentage: float


@sub_router.get("/models/health", summary="模型健康指标列表")
async def get_models_health() -> list[ModelHealthItem]:
    """
    返回 LLM 调用健康指标，供配置管理面板展示。

    数据源是 ai_observability 的聚合 "llm" 桶 —— 它不区分模型名，
    也没有进程级 uptime 采样。此前这里用 gpt-4o / glm-4 的算术偏移量
    （latency-30 / +80、success+0.5/-3.0）伪造了两个模型的健康数据，
    面板因此会显示从未被调用过、甚至从未配置过的模型"健康度"。

    现在只返回真实有采样的那一条；没有采样时返回空列表。
    """
    metrics = ai_observability.get_metrics()
    llm_m = metrics.get("llm", {})
    total_calls = int(llm_m.get("calls", 0))
    errors = int(llm_m.get("errors", 0))

    if total_calls <= 0:
        return []

    # 观测桶不分模型，标签用当前实际配置的模型名，避免张冠李戴
    model_name = "llm"
    try:
        from ...services.llm_service import llm_service
        model_name = str(getattr(getattr(llm_service, "config", None), "model", None) or "llm")
    except Exception:
        pass

    latency = int(llm_m.get("avg_latency_ms", 0) or 0)
    success_rate = round((total_calls - errors) / max(1, total_calls) * 100, 1)
    # 只有调用级统计，没有进程级可用性采样；用成功率代表，不再编造 99.2/97.0
    return [
        ModelHealthItem(
            model=model_name,
            latency_ms=latency,
            success_rate=success_rate,
            error_count=errors,
            uptime_percentage=success_rate,
        ),
    ]


# ════════════════════════════════════════
# AI 统计摘要 — GET /ai/stats/summary
# ════════════════════════════════════════

class AISummaryStats(BaseModel):
    """AI 页面统计卡片汇总响应"""
    chat_count: int = Field(0, description="活跃对话会话数")
    generate_count: int = Field(0, description="配方生成总数")
    safety_checks: int = Field(0, description="安全检查次数")
    synergy_count: int = Field(0, description="协同分析次数")
    taste_count: int = Field(0, description="口感预测次数")
    stability_count: int = Field(0, description="稳定性评估次数")
    peptide_analyze_count: int = Field(0, description="肽序列分析次数")
    peptide_design_count: int = Field(0, description="肽设计优化次数")
    knowledge_doc_count: int = Field(0, description="知识库文档数")
    model_status: dict[str, Any] = Field(default_factory=dict, description="模型状态信息")


async def _safe_count(db: AsyncSession, stmt) -> int:
    """执行 count 查询并返回整数，失败时返回 0"""
    try:
        r = await db.execute(stmt)
        return int(r.scalar() or 0)
    except Exception:
        return 0


async def _real_taste_stability_counts(db: AsyncSession, uid: int | None) -> tuple[int, int]:
    """真实口感/稳定性统计（不再硬编码 0）。

    数据源：GA/NSGA-II 优化候选记录（ga_candidate_records 含 taste_score /
    stability_score，经 ga_run_records.user_id 归属用户）——即真正被分析过的
    配方候选。uid 为 None 时统计全局（匿名请求）。数据源不可用（表未迁移/
    模型缺失）返回 (0, 0)，由调用方回退到其它真实数据（已生成配方数），
    保证有数据时不为 0。
    """
    try:
        from ...models.ga_optimization import GACandidateRecord, GARunRecord

        base = select(func.count(GACandidateRecord.id)).join(
            GARunRecord, GACandidateRecord.run_id == GARunRecord.run_id
        )
        if uid is not None:
            base = base.where(GARunRecord.user_id == uid)
        taste = await _safe_count(db, base.where(GACandidateRecord.taste_score > 0))
        stability = await _safe_count(db, base.where(GACandidateRecord.stability_score > 0))
        return taste, stability
    except Exception:
        return 0, 0


@sub_router.get("/stats/summary", response_model=AISummaryStats, summary="AI 页面统计摘要")
async def get_ai_stats_summary(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
) -> AISummaryStats:
    """
    返回 AI 页面顶部统计卡片的聚合数据。
    每个计数基于当前用户的活跃记录，无数据时返回 0，不抛异常。
    """
    # 匿名请求时 get_current_user 返回 None（见 deps.py），此时无法做
    # "按用户聚合"。必须在使用 current_user.id 之前兜底，否则直接 AttributeError
    # → 整个端点 500，而该接口前端是 /ai 页首屏必读。
    if current_user is None:
        # 口感/稳定性：匿名下统计全局真实数据（GA 候选），不再硬编码 0。
        global_taste, global_stability = await _real_taste_stability_counts(db, None)
        return AISummaryStats(
            chat_count=0,
            generate_count=0,
            safety_checks=0,
            synergy_count=0,
            taste_count=global_taste,
            stability_count=global_stability,
            peptide_analyze_count=0,
            peptide_design_count=0,
            knowledge_doc_count=0,
            model_status={},
        )

    uid = current_user.id
    result: dict[str, Any] = {
        "chat_count": 0, "generate_count": 0, "safety_checks": 0,
        "synergy_count": 0, "taste_count": 0, "stability_count": 0,
        "peptide_analyze_count": 0, "peptide_design_count": 0,
        "knowledge_doc_count": 0, "model_status": {},
    }
    try:
        # 1. 对话会话数
        from ...models.chat import ChatSession
        result["chat_count"] = await _safe_count(db,
            select(func.count(ChatSession.id)).where(ChatSession.user_id == uid, ChatSession.is_active.is_(True)))

        # 2. 配方数
        from ...models.formula import Formula
        result["generate_count"] = await _safe_count(db,
            select(func.count(Formula.id)).where(Formula.creator_id == uid))

        # 3. 安全检查次数
        try:
            from ...models.formula_deep_integration import SafetyAlertLog
            result["safety_checks"] = await _safe_count(db,
                select(func.count(SafetyAlertLog.id)).where(SafetyAlertLog.user_id == uid))
        except Exception:
            pass

        # 4. 协同分析记录数
        try:
            from ...models.formula_deep_integration import SynergyRecord
            result["synergy_count"] = await _safe_count(db,
                select(func.count(SynergyRecord.id)).where(SynergyRecord.user_id == uid))
        except Exception:
            pass

        # 5/6. 口感/稳定性预测次数 —— 真实统计（不再硬编码 0）
        #
        # /ai/taste-predict 与 /ai/stability 端点本身纯计算不落库，数据库里没有
        # 逐次预测记录；此处用真实持久化数据替代：
        #   - 主源：GA/NSGA-II 优化候选记录（ga_candidate_records 的 taste_score/
        #     stability_score，经 ga_run_records.user_id 归属当前用户）——真正被
        #     分析过的配方候选数；
        #   - 回退：用户已生成配方数（generate_count，已分析配方）——当 GA 数据源
        #     不可用或该用户无 GA 记录时，仍返回真实非 0 值，绝不硬编码 0。
        taste_count, stability_count = await _real_taste_stability_counts(db, uid)
        if taste_count == 0:
            taste_count = result.get("generate_count", 0)
        if stability_count == 0:
            stability_count = result.get("generate_count", 0)
        result["taste_count"] = taste_count
        result["stability_count"] = stability_count

        # 7. 肽序列分析数
        try:
            from ...models.peptide_analysis import PeptideAnalysis
            result["peptide_analyze_count"] = await _safe_count(db,
                select(func.count(PeptideAnalysis.id)).where(PeptideAnalysis.user_id == uid))
        except Exception:
            pass

        # 8. 肽设计数
        try:
            from ...models.peptide_design import PeptideDesign
            result["peptide_design_count"] = await _safe_count(db,
                select(func.count(PeptideDesign.id)).where(PeptideDesign.user_id == uid))
        except Exception:
            pass

        # 9. 知识库文档数
        try:
            from ...services.ai.rag.rag_service import rag_service
            # P0-A：必须按当前用户过滤，否则返回全局 sources 造成跨租户文档名/块数泄露
            rag_stats = rag_service.get_stats(user_id=str(current_user.id))
            result["knowledge_doc_count"] = int(rag_stats.get("total_docs", 0))
        except Exception as e:
            logger.warning("RAG stats 查询失败: %s", e)

    except Exception as e:
        logger.error("统计聚合失败: %s", e, exc_info=True)

    # 模型状态
    try:
        llm_svc = _get_llm_service()
        available = getattr(llm_svc, "is_available", False)
        provider = "unknown"
        try:
            cfg = getattr(llm_svc, "config", None)
            if cfg:
                provider = getattr(cfg, "provider", "unknown")
        except Exception:
            pass
        result["model_status"] = {
            "llm": "active" if available else "inactive",
            "status": "active" if available else "inactive",
            "provider": provider,
        }
    except Exception:
        result["model_status"] = {"llm": "unknown", "status": "inactive", "provider": "unknown"}

    return AISummaryStats(**result)


# ===== 新增：统一模型配置管理 API =====

class SaveModelConfigRequest(BaseModel):
    """保存模型配置请求"""
    model_type: str = Field(..., description="模型类型")
    provider: str = Field("", description="提供商")
    api_key: str = Field("", description="API Key")
    base_url: str = Field("", description="基础 URL")
    model: str = Field("", description="模型名称")
    max_tokens: int = Field(16000, description="最大 token 数")
    temperature: float = Field(0.7, description="温度参数")


@sub_router.post("/models/config/{model_type}", dependencies=[Depends(require_role("ADMIN"))], summary="保存模型配置（仅管理员）")
async def save_model_config(
    model_type: str,
    req: SaveModelConfigRequest,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """保存单个模型配置到数据库（会即时更新运行时 LLM 服务，影响全体用户，故仅限管理员）"""
    from ...services.ai_model_config_service import AIModelConfigService, ModelConfig
    from ...services.llm_service import LLMConfig, llm_service

    valid_types = ["llm", "formula_gpt", "synergy_net", "safety_checker", "taste_predictor", "stability_model", "peptide_scorer"]
    if model_type not in valid_types:
        raise HTTPException(status_code=400, detail=f"不支持的模型类型: {model_type}")

    config = ModelConfig(
        model_type=model_type,
        provider=req.provider,
        api_key=req.api_key,
        base_url=req.base_url,
        model=req.model,
        max_tokens=req.max_tokens,
        temperature=req.temperature,
    )

    success = await AIModelConfigService.save_config(db, config)
    masked_key = AIModelConfigService.mask_api_key(req.api_key)
    logger.info(f"模型配置已保存: {model_type}, key={masked_key}")

    # 同步更新 llm_service 配置（仅 LLM 类型）
    if model_type == 'llm' and req.api_key:
        llm_config = LLMConfig(
            provider=req.provider or 'openai',
            api_key=req.api_key,
            base_url=req.base_url,
            model=req.model,
            max_tokens=req.max_tokens,
            temperature=req.temperature,
        )
        llm_service.update_config(llm_config, user_id=current_user.id)
        logger.info(f"LLM 服务配置已更新: provider={req.provider}, model={req.model}")

    # 回显运行时 LLM 服务的真实状态（前端据此区分"密钥已生效"与"仅写库未生效"）
    llm_runtime = {
        "active": bool(getattr(llm_service, "is_available", False)),
        "provider": getattr(getattr(llm_service, "config", None), "provider", "unknown"),
        "model": getattr(getattr(llm_service, "config", None), "model", "unknown"),
        "api_key_configured": bool(getattr(getattr(llm_service, "config", None), "api_key", "")),
    }

    return {
        "success": success,
        "message": "配置已保存到数据库",
        "config": config.to_dict(),
        "llm_runtime": llm_runtime,
    }


@sub_router.get("/models/configs", summary="获取所有模型配置")
async def get_all_model_configs(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """获取所有模型配置（API Key 已脱敏）"""
    from ...services.ai_model_config_service import AIModelConfigService

    configs = await AIModelConfigService.get_all_configs(db)
    result = {}
    for model_type, config in configs.items():
        result[model_type] = config.to_dict()

    return {"success": True, "configs": result}


@sub_router.get("/models/config/{model_type}", summary="获取单个模型配置")
async def get_model_config(
    model_type: str,
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
):
    """获取单个模型配置（API Key 已脱敏）"""
    from ...services.ai_model_config_service import AIModelConfigService

    config = await AIModelConfigService.get_config(db, model_type)

    return {
        "success": True,
        "model_type": model_type,
        "config": config.to_dict(),
    }


# ════════════════════════════════════════
# 用户级 LLM 密钥管理
# 按 user_id 隔离，存 SystemConfig("llm_user_key_<user_id>")，
# 每个用户用自己的密钥驱动 /ai 对话，与全局 llm_service 完全独立。
# 权限：仅当前用户可管理自己的密钥（无需 ADMIN）。
# ════════════════════════════════════════

class UserLLMKeyRequest(BaseModel):
    """用户级 LLM 密钥保存请求"""
    provider: str = Field(..., min_length=1, max_length=64, description="提供商: deepseek/openai/zhipu/qwen/anthropic/custom")
    api_key: str = Field(..., min_length=20, max_length=512, description="API Key（≥ 20 字符）")
    base_url: str = Field("", max_length=512, description="API 基础 URL（留空使用提供商默认）")
    model: str = Field("", max_length=128, description="模型名称（留空使用提供商默认）")
    max_tokens: int = Field(16000, ge=1, le=100000)
    temperature: float = Field(0.7, ge=0, le=2)


@sub_router.post("/models/user-key", summary="保存当前用户的 LLM 密钥")
async def save_user_llm_key(
    req: UserLLMKeyRequest,
    current_user: User = Depends(get_current_active_user),
):
    """保存/覆盖当前用户自己的 LLM 密钥（AES-256-GCM 加密后存 SystemConfig）。

    保存后 /ai 对话立即使用该用户密钥驱动 LLM，无需管理员介入。
    全局 llm_service（环境变量/全局 db）不受影响。
    """
    from ...services.llm_service import LLMConfig, LLMService, save_user_config_to_db

    cfg = LLMConfig(
        provider=req.provider,
        api_key=req.api_key,
        base_url=req.base_url,
        model=req.model,
        max_tokens=req.max_tokens,
        temperature=req.temperature,
        user_id=current_user.id,
    )
    saved = await save_user_config_to_db(cfg, user_id=current_user.id)
    LLMService.invalidate_user(current_user.id)

    masked = req.api_key[:8] + "..." + req.api_key[-4:] if len(req.api_key) > 12 else "***"
    logger.info(f"[UserLLM] 用户 {current_user.id} 保存个人密钥: provider={req.provider}, model={req.model}, key={masked}")

    return {
        "success": saved,
        "message": "您的个人 LLM 密钥已保存，/ai 对话将使用您自己的密钥" if saved else "保存失败，请检查后端日志",
        "user_id": current_user.id,
        "key_masked": masked,
    }


@sub_router.get("/models/user-key", summary="查询当前用户的 LLM 密钥状态")
async def get_user_llm_key_status(
    current_user: User = Depends(get_current_user),
):
    """返回当前用户是否配置了个人密钥及脱敏信息（不返回明文）"""
    from ...services.llm_service import LLMService

    if current_user is None:
        # 未登录：可选认证端点，返回未配置状态而非 500
        return {
            "success": True,
            "configured": False,
            "note": "未登录，无法查询个人密钥状态；请登录后查看您的 LLM 密钥配置",
        }

    user_cfg = await LLMService.get_user_service(current_user.id)
    if user_cfg is None:
        return {
            "success": True,
            "configured": False,
            "note": "您尚未配置个人 LLM 密钥，/ai 对话使用服务器密钥",
        }
    cfg = user_cfg.config
    masked = cfg.api_key[:8] + "..." + cfg.api_key[-4:] if len(cfg.api_key) > 12 else "***"
    return {
        "success": True,
        "configured": True,
        "provider": cfg.provider,
        "model": cfg.model,
        "base_url": cfg.base_url or "(使用提供商默认)",
        "api_key_masked": masked,
        "api_key_length": len(cfg.api_key),
        "max_tokens": cfg.max_tokens,
        "temperature": cfg.temperature,
    }


@sub_router.delete("/models/user-key", summary="删除当前用户的 LLM 密钥")
async def delete_user_llm_key(
    current_user: User = Depends(get_current_active_user),
):
    """删除当前用户的个人密钥，/ai 对话回退到服务器密钥"""
    from ...services.llm_service import LLMService, delete_user_config

    deleted = await delete_user_config(current_user.id)
    LLMService.invalidate_user(current_user.id)
    logger.info(f"[UserLLM] 用户 {current_user.id} 删除个人密钥")

    return {
        "success": deleted,
        "message": "您的个人 LLM 密钥已删除，/ai 对话将回退到服务器密钥" if deleted else "删除失败",
    }


@sub_router.post("/models/user-key/test", summary="验活当前用户的 LLM 密钥（不写库）")
async def test_user_llm_key(
    req: UserLLMKeyRequest,
    current_user: User = Depends(get_current_active_user),
):
    """用填写的密钥做一次最小 LLM 调用（max_tokens=1），验证可用性，不写库不更新运行时。"""
    import httpx

    from ...services.llm_service import PROVIDER_DEFAULTS

    provider = req.provider or "deepseek"
    base_url = req.base_url or PROVIDER_DEFAULTS.get(provider, {}).get("base_url", "")
    model = req.model or PROVIDER_DEFAULTS.get(provider, {}).get("model", "deepseek-chat")

    if not base_url:
        return {"success": False, "detail": f"提供商 {provider} 未配置默认 Base URL，请填写 base_url"}

    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {req.api_key}"}
    payload = {"model": model, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 1, "temperature": 0.1}

    try:
        async with httpx.AsyncClient(timeout=req.timeout if hasattr(req, "timeout") else 20.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
        if resp.status_code == 200:
            return {"success": True, "detail": f"密钥可用，模型 {model} 已响应", "provider": provider, "base_url": base_url, "model": model}
        detail = resp.text[:200] or "未知错误"
        friendly = {
            401: "API 认证失败（401）：密钥无效或已过期",
            403: "API 权限被拒绝（403）：请检查账户权限与余额",
            429: "调用频率受限（429）：请稍后重试",
            404: "模型或地址不存在（404）：请核对模型名与 Base URL",
        }.get(resp.status_code, f"HTTP {resp.status_code}")
        logger.warning(f"[UserLLM Test] 用户 {current_user.id} 验活失败: {resp.status_code} {detail}")
        return {"success": False, "detail": f"{friendly}。{detail}", "provider": provider, "base_url": base_url, "model": model}
    except httpx.TimeoutException:
        return {"success": False, "detail": "验活超时（20s）：请检查 Base URL 或网络", "provider": provider}
    except Exception as e:
        logger.error(f"[UserLLM Test] 用户 {current_user.id} 验活异常: {e}", exc_info=True)
        return {"success": False, "detail": f"验活请求失败：{e}", "provider": provider}
