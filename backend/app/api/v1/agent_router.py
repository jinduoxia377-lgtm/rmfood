"""
Agent API 路由

提供 Agent 对话和执行端点：
- POST /api/v1/agent/execute        — 执行 Agent（快速/智能模式）
- GET  /api/v1/agent/tools          — 列出可用工具
- GET  /api/v1/agent/executions/{id} — 查询执行结果
- POST /api/v1/agent/stream         — 流式执行（SSE）
- POST /api/v1/agent/workflow/{type}/execute — 执行工作流
- GET  /api/v1/agent/workflow/executions/{id} — 查询工作流执行结果
- POST /api/v1/agent/workflow/{type}/execute/stream — 流式执行工作流（SSE）
"""
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ai.agent import AgentExecution, get_orchestrator
from app.services.ai.agent.workflow_engine import (
    WORKFLOW_TEMPLATES,
    get_workflow_engine,
)

from ...core.multi_tenant.tenant_security import (
    TenantContext,
    require_tenant,
    resolve_effective_tenant_id,
)
from ...core.security.security_middleware import CsrfProtectMiddleware
from ...models import User
from ..deps import get_current_active_user, get_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/agent", tags=["AI Agent"])

# 执行记录存储（P1-4）：进程内存态。单进程假设——多 worker（uvicorn --workers N）下
# 各 worker 各持一份，查询可能落在无记录 worker；进程重启后全部丢失。DAG 工作流路径已由
# workflows/workflow_tasks 表持久化（get_workflow_status 读 DB），此处为 /agent/execute 的执行
# 记录。持久化需新表（建议独立任务）；若需多副本/重启可靠，请落库（Redis/DB）而非内存。
_executions: dict[str, AgentExecution] = {}
_MAX_EXECUTIONS = 100


# ════════════════════════════════════════════
# Request schemas
# ════════════════════════════════════════════


class AgentExecuteRequest(BaseModel):
    """Agent 执行请求"""
    query: str = Field(..., min_length=1, max_length=2000, description="用户问题")
    mode: str = Field("smart", pattern="^(fast|smart)$", description="执行模式：fast=工具链直调, smart=LLM自主决策")
    tool_chain: Optional[list[list]] = Field(
        None,
        description="fast模式下的工具链，每项为 [tool_name, params_dict]",
    )
    max_steps: int = Field(5, ge=1, le=20, description="smart模式最大工具调用次数")


class ToolCallItem(BaseModel):
    name: str
    arguments: dict = {}


def _execution_context(
    user: User, tenant: TenantContext, db: AsyncSession,
) -> dict:
    """构建 Agent 执行上下文，供 bot_admin_tools 等工具读取身份信息（R3）。

    P0-1 修复：tenant_id 从已认证 User 解析（resolve_effective_tenant_id），
    不依赖 JWT/require_tenant 的 org_id——用户无 org 时 JWT 无 org_id，
    旧 `tenant.org_id` 为 None，工具侧 _resolve_identity 会回退租户 1。
    """
    return {
        "user_id": user.id if user else 0,
        "tenant_id": resolve_effective_tenant_id(user) if user else 1,
        "db": db,
    }


# ════════════════════════════════════════════
# Endpoints
# ════════════════════════════════════════════


@router.get("/tools", summary="列出可用工具")
async def list_tools(
    current_user: User = Depends(get_current_active_user),
):
    """返回当前注册的所有 Agent 工具列表（P1-1：补认证）"""
    orch = get_orchestrator()
    tools = orch.list_available_tools()
    return {"success": True, "tools": tools, "count": len(tools)}


@router.get("/csrf-token", summary="获取 CSRF Token")
async def get_csrf_token(request: Request):
    """
    获取 CSRF Token（SPA / 外部调用方双提交场景）

    响应体 `token` 与响应 Set-Cookie 的 `csrf_token` cookie 值**保持一致**。
    该 token 亦可用作 `X-CSRF-Token` 请求头（与 csrf_token cookie 双提交），
    例如调用 `POST /api/v1/ai/generate` 等受 CSRF 保护的端点时，
    直接取响应体 token 注入 `X-CSRF-Token` 头即可通过校验。
    """
    import secrets
    token = secrets.token_hex(32)
    response = JSONResponse(content={"token": token})
    # 与 CsrfProtectMiddleware 使用相同的 cookie 参数（key/httponly/samesite/secure/max_age），
    # 保证响应体 token 与 csrf_token cookie 值一致。
    response.set_cookie(
        key=CsrfProtectMiddleware.CSRF_COOKIE_NAME,
        value=token,
        httponly=False,  # 🔓 需要 JS 可读，用于 CSRF 双提交保护
        samesite="strict",
        secure=CsrfProtectMiddleware._csrf_cookie_secure(request),
        max_age=86400,  # 24 hours
    )
    return response


@router.post("/execute", summary="执行 Agent 任务")
async def execute_agent(
    req: AgentExecuteRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """
    执行 Agent 任务，返回结构化结果。

    - fast 模式：按预定义工具链顺序执行，适合已知流程
    - smart 模式：LLM 自主决定工具调用，适合开放式问题
    """
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="query 不能为空")

    orch = get_orchestrator()
    ctx = _execution_context(current_user, tenant, db)

    if req.mode == "fast":
        # 构建工具链
        tool_chain = req.tool_chain or [
            ["rag_retrieve", {"query": req.query, "top_k": 5}],
            ["compliance_check", {"ingredients": [], "target_population": "adults"}],
        ]
        execution = await orch.execute_fast(req.query, tool_chain, context=ctx)

    else:
        execution = await orch.execute_smart(
            req.query, max_steps=req.max_steps, context=ctx,
        )

    # 存储执行记录
    _executions[execution.execution_id] = execution
    if len(_executions) > _MAX_EXECUTIONS:
        # 清理最旧的记录
        oldest = next(iter(_executions))
        del _executions[oldest]

    return {
        "success": True,
        "data": execution.to_dict(),
    }


@router.get("/executions/{execution_id}", summary="查询执行结果")
async def get_execution(
    execution_id: str,
    tenant: TenantContext = Depends(require_tenant),
    current_user: User = Depends(get_current_active_user),
):
    """查询指定 Agent 执行的任务结果"""
    execution = _executions.get(execution_id)
    if not execution:
        raise HTTPException(status_code=404, detail=f"执行记录不存在: {execution_id}")
    return {"success": True, "data": execution.to_dict()}


@router.post("/execute/stream", summary="流式执行 Agent（SSE）")
async def execute_agent_stream(
    req: AgentExecuteRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """
    流式执行 Agent，通过 SSE 逐步推送中间结果。
    适合长时间运行的任务。
    """
    orch = get_orchestrator()
    ctx = _execution_context(current_user, tenant, db)

    def _sse(event: str, data) -> str:
        # Starlette StreamingResponse 只接受 bytes/str 分块；yield dict 会在
        # 真正流式消费时抛 RuntimeError。统一序列化为 SSE `data: <json>\n\n`。
        return f"data: {json.dumps({'event': event, 'data': data}, ensure_ascii=False)}\n\n"

    async def event_stream():
        yield _sse("start", {"query": req.query, "mode": req.mode})

        # P2-B2 修复：fast 分支原先只 yield 假 tool_start/tool_done 且恒调用
        # execute_smart（无视 mode）。现按 mode 真实执行，并按实际步骤推送事件。
        if req.mode == "fast":
            tool_chain = req.tool_chain or [
                ["rag_retrieve", {"query": req.query, "top_k": 5}],
                ["compliance_check", {"ingredients": [], "target_population": "adults"}],
            ]
            execution = await orch.execute_fast(req.query, tool_chain, context=ctx)
        else:
            execution = await orch.execute_smart(
                req.query, max_steps=req.max_steps, context=ctx,
            )

        # 按真实执行结果推送逐步事件
        for step in execution.steps:
            yield _sse("tool_start", {"tool": step.tool_name, "step_id": step.step_id})
            yield _sse("tool_done", {
                "tool": step.tool_name,
                "step_id": step.step_id,
                "status": step.status.value,
            })

        yield _sse("complete", execution.to_dict())
        yield _sse("done", "")

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/executions", summary="列出最近的执行记录")
async def list_executions(
    limit: int = Query(10, ge=1, le=50),
    tenant: TenantContext = Depends(require_tenant),
    current_user: User = Depends(get_current_active_user),
):
    """返回最近执行的 Agent 任务列表"""
    items = list(_executions.values())[-limit:]
    return {
        "success": True,
        "data": [e.to_dict() for e in items],
        "total": len(_executions),
    }


@router.delete("/executions/{execution_id}", summary="删除执行记录")
async def delete_execution(
    execution_id: str,
    tenant: TenantContext = Depends(require_tenant),
    current_user: User = Depends(get_current_active_user),
):
    """删除指定的执行记录"""
    if execution_id not in _executions:
        raise HTTPException(status_code=404, detail="执行记录不存在")
    del _executions[execution_id]
    return {"success": True, "message": "已删除"}


@router.get("/workflows/templates", summary="列出所有工作流模板")
async def list_workflow_templates(
    current_user: User = Depends(get_current_active_user),
):
    # P2-2：补全前端 WorkflowTemplate（deep_dev.ts）期望的 category/icon/node_count/
    # estimated_duration/nodes/edges/preset_config，使工作流编辑器能从 Agent 模板预填。
    template_info = {
        "formula_design": {"label": "配方设计", "desc": "RAG检索 → 配方生成 → 合规检查 → 报告输出", "category": "配方", "icon": "FlaskConical", "duration": "约 3–5 分钟"},
        "compliance_check": {"label": "合规预审", "desc": "多维度合规检查 + 自动修复建议", "category": "合规", "icon": "ShieldCheck", "duration": "约 2–4 分钟"},
        "experiment_plan": {"label": "实验方案", "desc": "配方 → 体外/体内实验设计 → 指标体系", "category": "实验", "icon": "TestTube", "duration": "约 4–6 分钟"},
        "ingredient_lookup": {"label": "原料查询", "desc": "药材功效/法规/配伍禁忌查询", "category": "查询", "icon": "Search", "duration": "约 1–2 分钟"},
        "full_pipeline": {"label": "全流程", "desc": "RAG→配方→合规→实验→报告完整链路", "category": "全流程", "icon": "Workflow", "duration": "约 6–10 分钟"},
    }
    items = []
    for wf_type, stages in WORKFLOW_TEMPLATES.items():
        info = template_info.get(wf_type, {})
        stage_names = [s.value if hasattr(s, 'value') else str(s) for s in stages]
        # 由 stage 结构推导 nodes/edges，供前端工作流编辑器预填
        nodes = [
            {"id": f"node_{i}", "type": "stage", "label": name, "stage": name}
            for i, name in enumerate(stage_names)
        ]
        edges = [
            {"id": f"edge_{i}", "source": f"node_{i}", "target": f"node_{i+1}"}
            for i in range(len(stage_names) - 1)
        ]
        items.append({
            "template_id": wf_type,
            "name": info.get("label", wf_type),
            "description": info.get("desc", ""),
            "stage_count": len(stages),
            "stages": stage_names,
            "category": info.get("category"),
            "icon": info.get("icon"),
            "node_count": len(stage_names),
            "estimated_duration": info.get("duration"),
            "nodes": nodes,
            "edges": edges,
            "preset_config": {"workflow_type": wf_type, "stages": stage_names},
        })
    return {"success": True, "items": items, "total": len(items)}


# ════════════════════════════════════════════
# 工作流端点
# ════════════════════════════════════════════


class WorkflowExecuteRequest(BaseModel):
    """工作流执行请求"""
    query: str = Field(..., min_length=1, max_length=2000, description="用户问题")
    max_steps: int = Field(10, ge=1, le=20, description="最大工具调用次数")


@router.post("/workflow/{workflow_type}/execute", summary="执行工作流")
async def execute_workflow(
    workflow_type: str,
    req: WorkflowExecuteRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """
    执行预定义工作流。

    支持的工作流类型：
    - formula_design: 配方设计全流程
    - compliance_check: 合规检查
    - experiment_plan: 实验方案生成
    - ingredient_lookup: 原料查询
    - full_pipeline: 全流程自动化
    """
    engine = get_workflow_engine()
    execution = await engine.execute(
        workflow_type=workflow_type,
        user_query=req.query,
        max_steps=req.max_steps,
        context=_execution_context(current_user, tenant, db),
    )
    return {"success": True, "data": execution.to_dict()}


@router.get("/workflow/executions/{execution_id}", summary="查询工作流执行结果")
async def get_workflow_execution(
    execution_id: str,
    tenant: TenantContext = Depends(require_tenant),
    current_user: User = Depends(get_current_active_user),
):
    """查询工作流执行结果"""
    engine = get_workflow_engine()
    # P1-4：执行记录已落库；异步读取（内存命中→读表回退），404 语义不变。
    execution = await engine.get_execution_async(execution_id)
    if not execution:
        raise HTTPException(status_code=404, detail=f"执行记录不存在: {execution_id}")
    return {"success": True, "data": execution.to_dict()}


@router.post("/workflow/{workflow_type}/execute/stream", summary="流式执行工作流（SSE）")
async def execute_workflow_stream(
    workflow_type: str,
    req: WorkflowExecuteRequest,
    tenant: TenantContext = Depends(require_tenant),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_active_user),
):
    """
    流式执行工作流，通过 SSE 逐步推送中间结果。
    """
    engine = get_workflow_engine()

    def _sse(event: str, data) -> str:
        # Starlette StreamingResponse 只接受 bytes/str 分块；yield dict 会在
        # 真正流式消费时抛 RuntimeError。统一序列化为 SSE `data: <json>\n\n`。
        return f"data: {json.dumps({'event': event, 'data': data}, ensure_ascii=False)}\n\n"

    async def event_stream():
        yield _sse("start", {"workflow_type": workflow_type, "query": req.query})

        async for event in engine.execute_stream(
            workflow_type=workflow_type,
            user_query=req.query,
            max_steps=req.max_steps,
            context=_execution_context(current_user, tenant, db),
        ):
            if event.get("type") == "done":
                # 前端 onComplete 期望完整 WorkflowExecution 对象
                # P1-4：异步读取（内存命中→读表回退），语义与同步 get_execution 一致。
                full = await engine.get_execution_async(event.get("execution_id", ""))
                data = full.to_dict() if full is not None else event
            else:
                data = event
            yield _sse(event["type"], data)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
