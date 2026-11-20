"""
配方报告真实分析 + AI 执行摘要 API

- POST /ai/formula/report/analyze       真实调用 synergy/compatibility/sensory 引擎，返回结构化分析（需登录）
- POST /ai/formula/report/ai-summary    调用 LLMService 生成真实 AI 执行摘要/方解叙事（需登录）

依赖写法与 formula_intelligence.py / chat.py 保持一致：
require_tenant + get_db_session + get_current_active_user。
诚实优先：引擎未覆盖的维度返回 pending/None；LLM 不可用时返回 success=false + error，
由前端降级到现有启发式摘要。
"""
import asyncio
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.multi_tenant.tenant_security import TenantContext, require_tenant
from ...services.report import analyze_formula_report, build_analysis_digest
from . import (
    User,
    _get_llm_service,
    get_current_active_user,
    get_db_session,
    logger,
)

sub_router = APIRouter(tags=["配方报告分析"])

# LLM 生成摘要的总超时（秒）
_AI_SUMMARY_TIMEOUT_S = 45.0


# ==================== Pydantic 模型 ====================


class ReportIngredientInput(BaseModel):
    """配方报告分析入参成分"""

    name: str = Field(..., min_length=1, max_length=200, description="成分名称")
    dosage: Optional[float] = Field(None, ge=0, description="剂量（克/天）")
    efficacy: Optional[str] = Field(None, max_length=200, description="功效描述（可选）")
    role: Optional[str] = Field(None, max_length=20, description="君臣佐使角色（可选）")
    amount_mg: Optional[float] = Field(None, ge=0, description="用量（毫克，可选）")
    percentage: Optional[float] = Field(None, ge=0, le=100, description="占比%（可选）")


class ReportAnalyzeRequest(BaseModel):
    """配方报告分析请求"""

    ingredients: List[ReportIngredientInput] = Field(
        ..., min_length=1, max_length=100, description="配方成分列表"
    )
    formula_id: Optional[str] = Field(None, max_length=64, description="配方标识（可选）")
    formula_name: Optional[str] = Field(None, max_length=200, description="配方名称（可选）")
    target_population: str = Field(
        default="adult",
        pattern="^(adult|pregnant|children|elderly)$",
        description="目标人群",
    )


class AiSummaryRequest(BaseModel):
    """AI 执行摘要请求"""

    ingredients: List[ReportIngredientInput] = Field(
        default_factory=list, description="配方成分列表（用于补充上下文）"
    )
    formula_name: Optional[str] = Field(None, max_length=200, description="配方名称")
    analysis: Optional[Dict[str, Any]] = Field(
        None, description="/report/analyze 返回的完整分析结果；未提供 digest 时用于生成事实摘要"
    )
    analysis_digest: Optional[str] = Field(
        None, max_length=8000, description="预生成的事实摘要文本（优先于 analysis）"
    )
    target_population: str = Field(default="adult", pattern="^(adult|pregnant|children|elderly)$")


# ==================== 端点实现 ====================


@sub_router.post("/formula/report/analyze", summary="配方报告真实分析（协同/兼容性/感官）")
async def report_analyze(
    req: ReportAnalyzeRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
) -> Dict[str, Any]:
    """
    对配方成分执行真实分析引擎汇总：

    - 协同作用：SynergyEngine.analyze_synergy（成分两两分析，5 种机制 + 综合 SI）
    - 兼容性：CompatibilityChecker.check_compatibility（化学/药理/营养/法规 4 层）
    - 感官：SensoryEvaluationEngine.evaluate（味觉/口感 profile，理论预测）

    诚实优先：引擎知识库未收录的成分/维度标注 pending；协同机制中依赖实测参数
    （Bliss/PK/Gibbs/Network）而无数据源时标记 data_source=pending，不以默认常量冒充实测值。
    """
    result = await analyze_formula_report(
        ingredients=[i.model_dump() for i in req.ingredients],
        formula_id=req.formula_id,
        target_population=req.target_population,
        db=db,
    )
    # 回显配方名称，便于前端展示
    result["formula_name"] = req.formula_name
    return result


@sub_router.post("/formula/report/ai-summary", summary="配方报告 AI 执行摘要/方解叙事")
async def report_ai_summary(
    req: AiSummaryRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
) -> Dict[str, Any]:
    """
    调用 LLMService.chat 生成一段真实的 AI 执行摘要/方解叙事（中医方解 + 现代机理）。

    输入为 /report/analyze 的分析结果（或其事实摘要）。LLM 仅基于提供的事实生成，
    不得编造引擎未算出的数据；无数据维度标注「待实测」。

    LLM 不可用/超时/失败时返回 success=false + error（HTTP 200），由前端降级到启发式摘要。
    """
    # 组织事实摘要
    digest = req.analysis_digest
    if not digest:
        if req.analysis:
            digest = build_analysis_digest(req.analysis, formula_name=req.formula_name)
        elif req.ingredients:
            # 仅成分、无分析结果：退化为成分清单事实
            ing_lines = [
                f"- {i.name}" + (f"（{i.dosage}g）" if i.dosage else "")
                for i in req.ingredients
            ]
            digest = "配方成分：\n" + "\n".join(ing_lines)
        else:
            raise HTTPException(status_code=422, detail="需提供 analysis、analysis_digest 或 ingredients 之一")

    llm = _get_llm_service()
    if llm is None or not getattr(llm, "is_available", False):
        return {
            "success": False,
            "summary": None,
            "error": {
                "code": "LLM_UNAVAILABLE",
                "message": "LLM 服务未配置或不可用，无法生成 AI 摘要",
            },
            "fallback_available": True,
        }

    system_prompt = (
        "你是一名资深的药食同源配方研发专家，精通中医方剂学（君臣佐使）与现代营养学/分子生物学机理。"
        "请基于【已提供的分析事实】撰写一段专业、循证、克制的执行摘要（方解叙事），要求：\n"
        "1. 结合中医方解（君臣佐使、性味归经）与现代科学机理（活性成分、通路、协同/拮抗）解释配方为何有效；\n"
        "2. 引用分析事实中的协同 SI、主导机制、兼容性得分与问题、感官评价等真实数据；\n"
        "3. 严禁编造分析中不存在的数据或结论；标注为「待实测/pending」的维度，明确说明其尚无实测数据，"
        "不得以推测冒充实测值；\n"
        "4. 证据等级不高时使用「现有研究表明可能具有……潜力」等克制表述；\n"
        "5. 给出适配人群与禁忌提示，并强调本建议为辅助调理，不能替代医师诊断与治疗；\n"
        "6. 语言为中文，结构清晰，控制在 300-500 字，不要使用 Markdown 标题层级，用自然段落。"
    )
    user_content = (
        f"请为以下配方生成执行摘要/方解叙事。\n\n"
        f"【分析事实】\n{digest}\n\n"
        f"请严格基于上述事实撰写，未提供的数据标注「待实测」。"
    )

    try:
        from ...services.llm_service import LLMMessage

        messages = [
            LLMMessage(role="system", content=system_prompt),
            LLMMessage(role="user", content=user_content),
        ]
        response = await asyncio.wait_for(
            llm.chat(messages, temperature=0.6),
            timeout=_AI_SUMMARY_TIMEOUT_S,
        )
    except asyncio.TimeoutError:
        logger.warning("[report/ai-summary] LLM 生成摘要超时（%ss）", _AI_SUMMARY_TIMEOUT_S)
        return {
            "success": False,
            "summary": None,
            "error": {
                "code": "LLM_TIMEOUT",
                "message": f"AI 摘要生成超时（>{_AI_SUMMARY_TIMEOUT_S}s）",
            },
            "fallback_available": True,
        }
    except RuntimeError as exc:
        # LLMService.chat 抛出的配置/认证类错误
        logger.warning("[report/ai-summary] LLM 调用失败: %s", exc)
        return {
            "success": False,
            "summary": None,
            "error": {
                "code": "LLM_ERROR",
                "message": f"LLM 调用失败：{exc}",
            },
            "fallback_available": True,
        }
    except Exception as exc:  # noqa: BLE001
        logger.error("[report/ai-summary] 生成摘要异常: %s", exc, exc_info=True)
        return {
            "success": False,
            "summary": None,
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "生成 AI 摘要时发生内部错误",
            },
            "fallback_available": True,
        }

    content = getattr(response, "content", None)
    if not content or not str(content).strip():
        return {
            "success": False,
            "summary": None,
            "error": {"code": "EMPTY_SUMMARY", "message": "LLM 返回空摘要"},
            "fallback_available": True,
        }

    return {
        "success": True,
        "summary": str(content).strip(),
        "model": getattr(response, "model", None),
        "provider": getattr(response, "provider", None),
        "usage": getattr(response, "usage", None),
        "fallback_available": False,
    }
