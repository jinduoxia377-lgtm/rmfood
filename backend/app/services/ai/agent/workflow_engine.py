"""
Agent 工作流编排引擎 (v1.0)

支持预定义工作流模板的自动执行：
- formula_design: 配方设计全流程（RAG→配方→合规→报告）
- compliance_check: 合规检查流程
- experiment_plan: 实验方案生成
- ingredient_lookup: 原料查询
- full_pipeline: 全流程自动化

每个工作流由多个 Stage 组成，Stage 之间通过共享上下文传递数据。
支持 SSE 流式推送中间结果。
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, AsyncIterator, Dict, List, Optional
from uuid import uuid4

from app.services.ai.agent.orchestrator import get_orchestrator
from app.services.ai.agent.tools import get_tool_registry
from app.services.ai.rag.rag_service import rag_service
from app.services.ai.rag.source_display import get_display_name
from app.services.ai.safety import check_output, check_prompt
from app.services.ai.shared.event_bus import Event, EventType, get_event_bus
from app.services.compliance.preset_constraints import get_constraint_engine

logger = logging.getLogger(__name__)

# ── P1-4 执行记录持久化（DB 为主 + 内存缓存）─────────────────────────
# 执行记录（WorkflowExecution）：
#   - **主存储**：`ai_agent_workflow_executions` 表（execute 结束后写入，
#     进程重启/多实例下可追溯；写入失败不抛，仅记日志）。
#   - **读缓存**：进程内 `self._executions` 字典（当前进程执行中/已完成的记录）。
# 读取策略：
#   - `get_execution(execution_id)`（同步）：仅供当前进程内存态读取，进程内
#     记录在 execute 时必然写入 `self._executions`，故同进程查询命中。
#   - `get_execution_async(execution_id)`（异步）：内存未命中时回退读表
#     （跨进程/重启后读取），并缓存回内存。因 agent_router 对
#     `get_execution` 为同步调用（不可改），跨进程读取请使用本异步方法。
# 注意：不要引入「双写不一致」——写入以表为主（DB 权威），内存仅作读缓存，
# 写入顺序为 表先、内存后；读取顺序为 内存先、表后。
# 已保证：execution_id 全局唯一（P1-5），避免同秒/同 query 覆盖。

# P2-B4：工作流执行记录内存上限（镜像 agent_router._MAX_EXECUTIONS），
# 防止无上限 in-memory dict 导致进程内存无界增长。
_MAX_WORKFLOW_EXECUTIONS = 100


class WorkflowStage(str, Enum):
    """工作流阶段"""
    RAG_RETRIEVE = "rag_retrieve"
    FORMULA_DESIGN = "formula_design"
    COMPLIANCE_CHECK = "compliance_check"
    EXPERIMENT_PLAN = "experiment_plan"
    REPORT_GENERATION = "report_generation"
    FINAL_ANSWER = "final_answer"


class WorkflowStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass
class WorkflowStageResult:
    """单个工作流阶段的执行结果"""
    stage: WorkflowStage
    success: bool
    output: Dict[str, Any] = field(default_factory=dict)
    error: Optional[str] = None
    latency_ms: float = 0.0
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


@dataclass
class WorkflowExecution:
    """工作流执行记录"""
    execution_id: str
    workflow_type: str
    user_query: str
    stages: List[WorkflowStageResult] = field(default_factory=list)
    shared_context: Dict[str, Any] = field(default_factory=dict)
    final_response: str = ""
    status: WorkflowStatus = WorkflowStatus.PENDING
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    total_latency_ms: float = 0.0
    error: Optional[str] = None

    def to_dict(self) -> dict:
        return {
            "execution_id": self.execution_id,
            "workflow_type": self.workflow_type,
            "user_query": self.user_query,
            "status": self.status.value,
            "total_latency_ms": round(self.total_latency_ms, 1),
            "stages": [
                {
                    "stage": s.stage.value,
                    "success": s.success,
                    "latency_ms": round(s.latency_ms, 1),
                    "error": s.error,
                }
                for s in self.stages
            ],
            "final_response": self.final_response,
            "final_response_preview": (
                self.final_response[:300] + "..."
                if len(self.final_response) > 300
                else self.final_response
            ),
        }


# ── 工作流模板定义 ─────────────────────────────────────────────────────

# 工作流模板 → 阶段序列。
# ⚠️ token 用量口径（勿误判为 bug）：仅 REPORT_GENERATION 阶段的辨证 LLM 回传真实
# token（见 _stage_report_generation → _merge_token_usage）。因此只有含该阶段的
# formula_design / full_pipeline 会产生非零 token。compliance_check（纯规则引擎）、
# ingredient_lookup（RAG 检索，无生成式 LLM）、experiment_plan（工具调用）三类模板
# 不含任何 LLM 阶段 → 其 token=0 是诚实结果。采集逻辑已下沉到 _execute_stage
# （_merge_token_usage），未来任一 _stage_* 接入 LLM 并在返回 dict 带 token_usage
# 即自动累加，无需再改 _record_usage。
WORKFLOW_TEMPLATES: Dict[str, List[WorkflowStage]] = {
    "formula_design": [
        WorkflowStage.RAG_RETRIEVE,
        WorkflowStage.FORMULA_DESIGN,
        WorkflowStage.COMPLIANCE_CHECK,
        WorkflowStage.REPORT_GENERATION,
        WorkflowStage.FINAL_ANSWER,
    ],
    "compliance_check": [
        WorkflowStage.COMPLIANCE_CHECK,
        WorkflowStage.FINAL_ANSWER,
    ],
    "experiment_plan": [
        WorkflowStage.RAG_RETRIEVE,
        WorkflowStage.FORMULA_DESIGN,
        WorkflowStage.EXPERIMENT_PLAN,
        WorkflowStage.FINAL_ANSWER,
    ],
    "ingredient_lookup": [
        WorkflowStage.RAG_RETRIEVE,
        WorkflowStage.FINAL_ANSWER,
    ],
    "full_pipeline": [
        WorkflowStage.RAG_RETRIEVE,
        WorkflowStage.FORMULA_DESIGN,
        WorkflowStage.COMPLIANCE_CHECK,
        WorkflowStage.EXPERIMENT_PLAN,
        WorkflowStage.REPORT_GENERATION,
        WorkflowStage.FINAL_ANSWER,
    ],
}


# ── 工作流引擎 ─────────────────────────────────────────────────────────

class WorkflowEngine:
    """
    Agent 工作流编排引擎

    用法：
        engine = WorkflowEngine()
        execution = await engine.execute(
            workflow_type="formula_design",
            user_query="帮我设计一款针对高血糖人群的枸杞饮品配方",
        )
    """

    def __init__(self):
        self._registry = get_tool_registry()
        self._orchestrator = get_orchestrator()
        self._event_bus = get_event_bus()
        self._executions: Dict[str, WorkflowExecution] = {}

    async def execute(
        self,
        workflow_type: str,
        user_query: str,
        max_steps: int = 10,
        context: Optional[Dict[str, Any]] = None,
    ) -> WorkflowExecution:
        """
        执行工作流

        Args:
            workflow_type: 工作流模板名称
            user_query: 用户问题
            max_steps: 最大工具调用次数（smart模式）
            context: 附加执行上下文（R3：注入 user_id/tenant_id/db，供工具读取身份）

        Returns:
            WorkflowExecution: 执行记录
        """
        if workflow_type not in WORKFLOW_TEMPLATES:
            raise ValueError(f"未知工作流类型: {workflow_type}")

        execution_id = f"wf-{int(time.time() * 1000)}-{uuid4().hex[:6]}"
        execution = WorkflowExecution(
            execution_id=execution_id,
            workflow_type=workflow_type,
            user_query=user_query,
            started_at=datetime.now(timezone.utc),
            status=WorkflowStatus.RUNNING,
        )
        if context:
            execution.shared_context.update(context)
        self._executions[execution_id] = execution
        # P2-B4：限制执行记录内存占用，超出时淘汰最旧记录
        if len(self._executions) > _MAX_WORKFLOW_EXECUTIONS:
            oldest = next(iter(self._executions))
            del self._executions[oldest]

        # 安全检查：Prompt 注入检测
        guard_result = check_prompt(user_query)
        if guard_result.is_blocked:
            execution.status = WorkflowStatus.FAILED
            execution.error = f"输入被安全系统拦截: {guard_result.action}"
            execution.completed_at = datetime.now(timezone.utc)
            execution.total_latency_ms = 0.0
            return execution

        # 发布开始事件
        await self._event_bus.publish(Event(
            event_type=EventType.AGENT_EXECUTION_DONE,
            payload={"execution_id": execution_id, "status": "started"},
        ))

        total_start = time.time()
        stages = WORKFLOW_TEMPLATES[workflow_type]

        try:
            for stage in stages:
                stage_result = await self._execute_stage(stage, execution, max_steps)
                execution.stages.append(stage_result)

                # 发布阶段完成事件
                await self._event_bus.publish(Event(
                    event_type=EventType.AGENT_STEP_COMPLETED,
                    payload={
                        "execution_id": execution_id,
                        "stage": stage.value,
                        "success": stage_result.success,
                    },
                ))

                if not stage_result.success:
                    execution.status = WorkflowStatus.FAILED
                    execution.error = f"阶段 {stage.value} 执行失败: {stage_result.error}"
                    break

            if execution.status == WorkflowStatus.RUNNING:
                execution.status = WorkflowStatus.COMPLETED
                execution.final_response = self._build_final_response(execution)

        except Exception as e:
            execution.status = WorkflowStatus.FAILED
            execution.error = str(e)
            logger.error(f"工作流执行异常: {e}", exc_info=True)

        execution.completed_at = datetime.now(timezone.utc)
        execution.total_latency_ms = (time.time() - total_start) * 1000

        # P3-B-usage：记录工作流执行产生的 LLM token 用量（非致命）
        await self._record_usage(execution, context)

        # 发布完成事件
        await self._event_bus.publish(Event(
            event_type=EventType.AGENT_EXECUTION_DONE,
            payload={
                "execution_id": execution_id,
                "status": execution.status.value,
                "latency_ms": execution.total_latency_ms,
            },
        ))

        # P1-4：持久化执行记录（DB 为主；失败不抛，仅记日志）
        await self._persist_execution(execution, context)

        logger.info(
            "工作流执行完成: %s id=%s stages=%d latency=%.0fms",
            workflow_type, execution_id, len(execution.stages),
            execution.total_latency_ms,
        )
        return execution

    async def _persist_execution(self, execution: WorkflowExecution, context: Optional[dict]) -> None:
        """将执行记录写入 `ai_agent_workflow_executions`（P1-4，非致命）。

        DB 为权威存储；内存 `self._executions` 仅作读缓存。写入失败只记日志，
        不向上抛（执行结果仍由返回值返回，内存态已更新，降级为纯内存运行）。
        """
        try:
            db = (context or {}).get("db")
            if db is None:
                return
            from sqlalchemy import select

            from ....models.workflow import AgentWorkflowExecution
            exists = (await db.execute(
                select(AgentWorkflowExecution.id).where(
                    AgentWorkflowExecution.execution_id == execution.execution_id
                ).limit(1)
            )).scalar_one_or_none()
            if exists:
                return  # 幂等：已写入
            db.add(AgentWorkflowExecution(
                execution_id=execution.execution_id,
                workflow_type=execution.workflow_type,
                user_id=int((context or {}).get("user_id") or 0),
                tenant_id=int((context or {}).get("tenant_id") or 1),
                status=execution.status.value,
                output_json=execution.to_dict(),
            ))
            await db.commit()
        except Exception as e:
            logger.warning(f"[WorkflowEngine] 执行记录持久化失败（非致命）: {e}")

    async def get_execution_async(self, execution_id: str) -> Optional[WorkflowExecution]:
        """读取执行记录：内存缓存优先，未命中回退读表（跨进程/重启后）。

        非致命：读表失败返回 None（与内存未命中一致）。仅异步调用者可用；
        agent_router 的同步 `get_execution` 无法 await，跨进程读取请使用本方法。
        """
        execution = self._executions.get(execution_id)
        if execution is not None:
            return execution
        try:
            from sqlalchemy import select

            # 懒加载会话工厂：避免在无上下文时依赖请求级 db
            from app.core.database.session import async_session_factory

            from ....models.workflow import AgentWorkflowExecution
            async with async_session_factory() as db:
                row = (await db.execute(
                    select(AgentWorkflowExecution).where(
                        AgentWorkflowExecution.execution_id == execution_id
                    )
                )).scalar_one_or_none()
            if row is None or not row.output_json:
                return None
            restored = self._execution_from_dict(row.output_json)
            if restored is not None:
                self._executions[execution_id] = restored
            return restored
        except Exception as e:
            logger.warning(f"[WorkflowEngine] 执行记录读取失败（非致命）: {e}")
            return None

    @staticmethod
    def _execution_from_dict(d: dict) -> Optional[WorkflowExecution]:
        """从 output_json 反序列化 WorkflowExecution（最佳努力）。"""
        try:
            execution = WorkflowExecution(
                execution_id=d["execution_id"],
                workflow_type=d.get("workflow_type", ""),
                user_query=d.get("user_query", ""),
                status=WorkflowStatus(d.get("status", "running")),
                final_response=d.get("final_response", ""),
                total_latency_ms=float(d.get("total_latency_ms", 0.0) or 0.0),
            )
            for s in d.get("stages", []) or []:
                execution.stages.append(WorkflowStageResult(
                    stage=WorkflowStage(s.get("stage", "rag_retrieve")),
                    success=bool(s.get("success", False)),
                    output=s.get("output", {}),
                    error=s.get("error"),
                    latency_ms=float(s.get("latency_ms", 0.0) or 0.0),
                ))
            return execution
        except Exception as e:
            logger.warning(f"[WorkflowEngine] 执行记录反序列化失败（非致命）: {e}")
            return None

    @staticmethod
    def _merge_token_usage(shared_context: Dict[str, Any], usage: Optional[Dict[str, Any]]) -> None:
        """把单个阶段产生的真实 token 用量累加进 shared_context["_token_usage"]。

        P3-B-usage 下沉采集核心：供 _execute_stage 在每个阶段完成后调用。
        - usage 为空 / 无有效数值 → 直接跳过（确定性工具阶段无 LLM 调用，
          绝不编造 token，保持 0）。
        - 已有累加值时按 prompt/completion/total 分别相加（幂等合并，可重复调用）。
        - 键结构 {prompt_tokens, completion_tokens, total_tokens} 与
          _stage_report_generation 的 _wf_token_usage 一致。
        """
        if not usage or not isinstance(usage, dict):
            return
        prompt = int(usage.get("prompt_tokens", 0) or 0)
        completion = int(usage.get("completion_tokens", 0) or 0)
        if prompt <= 0 and completion <= 0:
            return  # 无真实 LLM 用量，跳过
        total = usage.get("total_tokens")
        total = int(total) if total else (prompt + completion)

        acc = shared_context.setdefault("_token_usage", {})
        if not isinstance(acc, dict):
            acc = {}
            shared_context["_token_usage"] = acc
        acc["prompt_tokens"] = int(acc.get("prompt_tokens", 0) or 0) + prompt
        acc["completion_tokens"] = int(acc.get("completion_tokens", 0) or 0) + completion
        acc["total_tokens"] = int(acc.get("total_tokens", 0) or 0) + total

    async def _record_usage(self, execution: WorkflowExecution, context: Optional[dict]) -> None:
        """将工作流执行产生的 LLM token 用量写入 ai_bot_usage（Phase 3，非致命）。

        P3-B-usage 修复：此前仅 bot_manager（Bot 对话）写入用量，
        workflow/agent 路径不写 → /usage/stats 恒为 0。此方法覆盖工作流路径。
        token 用量自 shared_context["_token_usage"] 读取，该字段现由
        _execute_stage 在每个阶段完成后经 _merge_token_usage 统一累加——任何
        真正触发 LLM 的阶段（当前为报告阶段的辨证 LLM，未来可扩展）都会贡献
        真实用量；全程无 LLM 阶段的工作流（如纯确定性路径）则诚实为 0，不编造。
        """
        try:
            db = (context or {}).get("db")
            if db is None:
                return
            from ....models.usage import AiBotUsage
            tenant_id = int((context or {}).get("tenant_id") or 1)
            user_id = int((context or {}).get("user_id") or 0)
            tu = execution.shared_context.get("_token_usage") or {}
            db.add(AiBotUsage(
                tenant_id=tenant_id,
                bot_id=None,  # 工作流级执行，无单 Bot
                user_id=user_id,
                model="workflow",
                prompt_tokens=int(tu.get("prompt_tokens", 0) or 0),
                completion_tokens=int(tu.get("completion_tokens", 0) or 0),
                endpoint="workflow",
                task_execution_id=execution.execution_id,
            ))
            await db.commit()
        except Exception as e:
            logger.warning(f"[Usage] 工作流用量记录失败（非致命）: {e}")

    async def execute_stream(
        self,
        workflow_type: str,
        user_query: str,
        max_steps: int = 10,
        context: Optional[Dict[str, Any]] = None,
    ) -> AsyncIterator[dict]:
        """
        流式执行工作流，逐步推送中间结果

        推送事件格式：
        - {"type": "start", "execution_id": str}
        - {"type": "stage_start", "stage": str}
        - {"type": "stage_done", "stage": str, "success": bool, "latency_ms": float}
        - {"type": "content", "content": str}
        - {"type": "done", "execution_id": str, "final_response": str}
        - {"type": "error", "message": str}
        """
        try:
            execution = await self.execute(workflow_type, user_query, max_steps, context=context)

            yield {"type": "start", "execution_id": execution.execution_id}

            for stage_result in execution.stages:
                yield {
                    "type": "stage_start",
                    "stage": stage_result.stage.value,
                }
                yield {
                    "type": "stage_done",
                    "stage": stage_result.stage.value,
                    "success": stage_result.success,
                    "latency_ms": stage_result.latency_ms,
                }

            if execution.status == WorkflowStatus.COMPLETED:
                yield {"type": "content", "content": execution.final_response}
                yield {
                    "type": "done",
                    "execution_id": execution.execution_id,
                    "final_response": execution.final_response,
                }
            else:
                yield {
                    "type": "error",
                    "message": execution.error or "未知错误",
                }

        except Exception as e:
            yield {"type": "error", "message": str(e)}

    async def _execute_stage(
        self,
        stage: WorkflowStage,
        execution: WorkflowExecution,
        max_steps: int,
    ) -> WorkflowStageResult:
        """执行单个工作流阶段"""
        start_time = time.time()

        try:
            # 确保查询上下文可用
            execution.shared_context["_last_query"] = execution.user_query

            if stage == WorkflowStage.RAG_RETRIEVE:
                result = await self._stage_rag_retrieve(
                    execution.user_query, execution.shared_context
                )
            elif stage == WorkflowStage.FORMULA_DESIGN:
                result = await self._stage_formula_design(
                    execution.shared_context, max_steps
                )
            elif stage == WorkflowStage.COMPLIANCE_CHECK:
                result = await self._stage_compliance_check(execution.shared_context)
            elif stage == WorkflowStage.EXPERIMENT_PLAN:
                result = await self._stage_experiment_plan(execution.shared_context)
            elif stage == WorkflowStage.REPORT_GENERATION:
                result = await self._stage_report_generation(execution.shared_context)
            elif stage == WorkflowStage.FINAL_ANSWER:
                result = await self._stage_final_answer(execution)
            else:
                result = {"success": False, "error": f"未知阶段: {stage}"}

            latency = (time.time() - start_time) * 1000

            # P3-B-usage 下沉采集：任何阶段若在返回 dict 中携带 "token_usage"
            # （结构 {prompt_tokens, completion_tokens, total_tokens?}，与
            # _stage_report_generation 的 _wf_token_usage 一致），就在此统一累加进
            # shared_context["_token_usage"]。确定性工具阶段不返回该键 → 自动跳过，
            # 绝不编造 token。报告阶段仍在内部直接赋值 context["_token_usage"]
            # （见 _stage_report_generation），两者经 _merge_token_usage 幂等合并，
            # 不会重复计数。
            self._merge_token_usage(execution.shared_context, result.get("token_usage"))

            return WorkflowStageResult(
                stage=stage,
                success=result.get("success", False),
                output=result.get("output", {}),
                error=result.get("error"),
                latency_ms=latency,
            )

        except Exception as e:
            latency = (time.time() - start_time) * 1000
            logger.error(f"阶段 {stage.value} 执行异常: {e}", exc_info=True)
            return WorkflowStageResult(
                stage=stage,
                success=False,
                error=str(e),
                latency_ms=latency,
            )

    # ── 阶段实现 ──────────────────────────────────────────────────────

    async def _stage_rag_retrieve(
        self, query: str, context: Dict[str, Any]
    ) -> Dict[str, Any]:
        """RAG 检索阶段"""
        try:
            # P0-4：从执行上下文取 user_id 传给 augment_query。
            # 执行上下文由 agent_router._execution_context 注入（user_id/tenant_id/db）。
            # user.id 为 int，需转 str 以匹配向量库 metadata["user_id"]（存储为 str）。
            ctx_user_id = context.get("user_id")
            if ctx_user_id:
                user_id = str(ctx_user_id)
            else:
                # 无用户上下文时兜底为 system（只检索公共种子库），绝不泄露跨租户数据
                user_id = "system"
                logger.warning(
                    "[WorkflowEngine] 执行上下文缺少 user_id，RAG 检索兜底为 system（仅公共种子库）"
                )
            result = await rag_service.augment_query(query, top_k=5, user_id=user_id)
            context["rag_results"] = [
                {
                    "content": c.chunk.content,
                    "source": c.chunk.metadata.get("source", "unknown"),
                    "display_name": get_display_name(c.chunk.metadata.get("source", "unknown")),
                    "score": round(c.score, 4),
                }
                for c in result.chunks
            ]
            context["augmented_prompt"] = result.augmented_prompt
            logger.info("RAG 检索完成: %d 条结果", len(result.chunks))
            return {"success": True, "output": {"chunks_count": len(result.chunks)}}
        except Exception as e:
            # P1-8 修复：不再静默返回 success=True（此前失败被掩盖为成功）。
            # 保留 success=True 以不中断主链路（降级为直接回答仍可交付），
            # 但将 degraded/error 显式写入 output 供前端透明提示（与报告阶段一致）。
            logger.warning(f"RAG 检索失败，降级到直接回答: {e}")
            context["rag_results"] = []
            return {
                "success": True,
                "output": {
                    "chunks_count": 0,
                    "degraded": True,
                    "error": str(e),
                },
            }

    async def _stage_formula_design(
        self, context: Dict[str, Any], max_steps: int
    ) -> Dict[str, Any]:
        """配方设计阶段 — 确定性工具链（不依赖 LLM function calling）"""
        try:
            query = context.get("_last_query", "")

            # ── 1. 从查询中提取参数（规则 + LLM 辅助）──────────────────
            # 默认值
            target_effects = ["辅助降血糖", "调节代谢"]
            product_type = "饮品"
            target_population = "高血糖人群"

            # 从 query 中提取功效关键词
            effect_map = {
                "助眠": ["改善睡眠", "安神"],
                "失眠": ["改善睡眠", "安神"],
                "睡眠": ["改善睡眠", "安神"],
                "护肝": ["护肝解酒", "保肝"],
                "健脾": ["健脾养胃", "促进消化"],
                "免疫": ["增强免疫", "提高抵抗力"],
                "润肠": ["润肠通便", "改善肠道"],
                "美容": ["美容养颜", "抗氧化"],
                "降糖": ["辅助降血糖", "调节血糖"],
                "血糖": ["辅助降血糖", "调节血糖"],
                "降脂": ["辅助降血脂", "调节血脂"],
                "降尿酸": ["辅助降尿酸", "调节尿酸"],
                "尿酸": ["辅助降尿酸", "调节尿酸"],
                "降压": ["辅助降血压", "平稳血压"],
                "血压": ["辅助降血压", "平稳血压"],
                "减肥": ["减脂瘦身", "调节代谢"],
                "肥胖": ["减脂瘦身", "调节代谢"],
            }
            for keyword, effects in effect_map.items():
                if keyword in query:
                    target_effects = effects
                    break

            # 从 query 中提取产品类型
            type_keywords = {"茶饮": "代用茶", "口服液": "口服液", "软糖": "软糖",
                             "固体饮料": "固体饮料", "膏方": "膏方", "代餐": "代餐粉"}
            for kw, ptype in type_keywords.items():
                if kw in query:
                    product_type = ptype
                    break

            # 从 query 中提取目标人群
            pop_keywords = {"中老年": "中老年", "女性": "女性群体", "上班族": "上班族",
                            "熬夜": "熬夜人群", "运动": "运动人群", "儿童": "儿童"}
            for kw, pop in pop_keywords.items():
                if kw in query and kw not in query.replace(target_population, ""):
                    target_population = pop
                    break

            # ── 2. 直接调用工具生成配方 ────────────────────────────────
            formula_tool = self._registry.get("generate_formula")
            if formula_tool:
                formula_result = await formula_tool.execute({
                    "target_effects": target_effects,
                    "product_type": product_type,
                    "target_population": target_population,
                }, context)
                context["formula_data"] = formula_result.data if formula_result.success else {}
                logger.info("配方生成: success=%s keys=%s", formula_result.success,
                            list(formula_result.data.keys()) if formula_result.data else "None")
            else:
                logger.warning("generate_formula 工具未注册")

            # ── 3. 合规检查由独立阶段 _stage_compliance_check 处理 ─────────
            # （此处不重复调用，避免数据格式不匹配导致误判）

            # ── 4. 配方数据已就绪，报告生成由 _stage_report_generation 完成 ──
            logger.info("配方设计阶段完成，药材数=%d", len(context.get("formula_data", {}).get("data", [])))
            return {
                "success": True,
                "output": {"response_preview": context["formula_data"]["summary"][:100] if context.get("formula_data") else "N/A"},
            }
        except Exception as e:
            logger.error(f"配方设计阶段失败: {e}", exc_info=True)
            return {"success": False, "error": str(e)}

    async def _stage_compliance_check(
        self, context: Dict[str, Any]
    ) -> Dict[str, Any]:
        """合规检查阶段（前置约束）"""
        try:
            from app.services.compliance.formula_compliance import get_compliance_service
            compliance_service = get_compliance_service()
            constraint_engine = get_constraint_engine()

            # 从 formula_data 提取药材名称列表
            formula_data = context.get("formula_data", {})
            herbs_list = formula_data.get("data", [])
            if not herbs_list or not isinstance(herbs_list, list):
                return {
                    "success": True,
                    "output": {
                        "status": "skipped",
                        "message": "配方信息未找到，跳过合规检查",
                    },
                }

            # 构建合规检查需要的 ingredients 格式
            ingredients = []
            for herb in herbs_list:
                if isinstance(herb, dict):
                    name = herb.get("name", "")
                    dosage = herb.get("dosage", "")
                    if name:
                        # 解析剂量（如 "15g" → 15000mg）
                        try:
                            mg = int(float(dosage.replace("g", "").replace("mg", "")) * 1000) if "g" in dosage.lower() else int(dosage.replace("mg", ""))
                        except (ValueError, AttributeError):
                            mg = 0
                        ingredients.append({"name": name, "dosage_mg": mg})

            if not ingredients:
                return {
                    "success": True,
                    "output": {
                        "status": "skipped",
                        "message": "无法解析配方成分，跳过合规检查",
                    },
                }

            # 应用前置约束
            constrained = constraint_engine.apply_constraints(
                {"ingredients": ingredients}
            )
            context["constrained_ingredients"] = constrained.get("ingredients", ingredients)

            # 执行合规检查
            result = compliance_service.check_compliance(
                context["constrained_ingredients"]
            )
            context["compliance_result"] = result.to_dict()

            # 不合规时自动修复
            if result.score < 70:
                fixed = compliance_service.auto_fix_compliance(
                    context["constrained_ingredients"]
                )
                context["fixed_ingredients"] = fixed["fixed_ingredients"]
                context["compliance_fixes"] = fixed["fixes"]

            return {
                "success": True,
                "output": {
                    "score": result.score,
                    "status": result.status,
                    "violations_count": len(result.violations),
                },
            }
        except Exception as e:
            # P1-8 修复：保留 success=True（合规失败不中断主链路），但显式写入
            # degraded/error，避免失败被掩盖为"成功"。
            logger.warning(f"合规检查失败: {e}")
            return {
                "success": True,
                "output": {
                    "status": "error",
                    "message": str(e),
                    "degraded": True,
                    "error": str(e),
                },
            }

    async def _stage_experiment_plan(
        self, context: Dict[str, Any]
    ) -> Dict[str, Any]:
        """实验方案生成阶段"""
        try:
            from app.services.ai.agent.tools.experiment_tool import ExperimentPlanTool
            tool = ExperimentPlanTool()
            result = await tool.execute({
                "formula": {"name": "AI设计配方", "ingredients": []},
                "experiment_type": "both",
                "target_effect": "综合功效验证",
            }, context)
            context["experiment_plan"] = result.data
            return {
                "success": True,
                "output": {"steps_count": len(result.data.get("steps", []))},
            }
        except Exception as e:
            # P1-8 修复：保留 success=True（实验方案失败不中断主链路），但显式写入
            # degraded/error，避免失败被掩盖为"成功"。
            logger.warning(f"实验方案生成失败: {e}")
            return {
                "success": True,
                "output": {
                    "steps_count": 0,
                    "degraded": True,
                    "error": str(e),
                },
            }

    async def _stage_report_generation(
        self, context: Dict[str, Any]
    ) -> Dict[str, Any]:
        """报告生成阶段 — 整合配方+合规数据，生成完整五段式报告"""
        try:
            from app.services.ai.agent.orchestrator import (
                AgentStep,
                AgentStepStatus,
            )
            from app.services.ai.agent.tools import ToolResult

            orch = get_orchestrator()
            query = context.get("_last_query", "")

            # 构建 mock_steps（包含配方 + 合规两个工具结果）
            mock_steps = []
            formula_data = context.get("formula_data", {})
            if formula_data:
                tr = ToolResult(tool_name="generate_formula", success=True,
                                data=formula_data)
                mock_steps.append(AgentStep(
                    step_id="step-formula", tool_name="generate_formula",
                    params={}, status=AgentStepStatus.SUCCESS, result=tr,
                ))

            comp_result = context.get("compliance_result")
            if comp_result:
                tr2 = ToolResult(tool_name="compliance_check", success=True,
                                 data=comp_result)
                mock_steps.append(AgentStep(
                    step_id="step-comp", tool_name="compliance_check",
                    params={}, status=AgentStepStatus.SUCCESS, result=tr2,
                ))

            # ── 知识图谱协同效应推理（kg_reason 工具）───────────────────
            # 历史缺陷：orchestrator 误读不存在的 kg_infer 工具，KG 推理永远为空。
            # 此处显式调用已注册的 kg_reason 工具并注入 mock_steps，
            # 使 _build_response 渲染真实的图谱协同效应（无图谱数据时优雅降级）。
            try:
                herb_names = []
                for h in (formula_data or {}).get("data", []) or []:
                    if isinstance(h, dict) and h.get("name"):
                        herb_names.append(h["name"])
                if len(herb_names) >= 2:
                    kg_tool = self._registry.get("kg_reason")
                    if kg_tool is not None:
                        kg_res = await kg_tool.execute(
                            {"reasoning_type": "synergy", "herbs": herb_names},
                            context,
                        )
                        if kg_res.success and kg_res.data:
                            mock_steps.append(AgentStep(
                                step_id="step-kg", tool_name="kg_reason",
                                params={"reasoning_type": "synergy"},
                                status=AgentStepStatus.SUCCESS,
                                result=kg_res,
                            ))
                            logger.info(
                                "KG 协同推理注入报告: herbs=%d synergies=%d",
                                len(herb_names),
                                len((kg_res.data or {}).get("synergies", [])),
                            )
            except Exception as kg_err:
                logger.warning(f"[WorkflowEngine] KG 协同推理失败（忽略）: {kg_err}")

            # 生成完整五段式报告（含方解机理、合规建议）
            # P1-B1 修复：_build_response 是 async def，必须 await。
            # 历史缺陷：缺失 await 使此处存入 coroutine，下游 len() 抛
            # TypeError 被 except 静默吞掉，5 段式报告恒降级为占位。
            # P3-B-usage：捕获辨证 LLM token 用量，供 execute 记录 ai_bot_usage。
            _wf_token_usage: dict = {}
            # P2 修复：报告阶段辨证 LLM 补传 user_id（从执行上下文取），
            # 使 analyze_dialectics 走个性化检索，而非退化为全局检索。
            _wf_user_id = str(context["user_id"]) if context.get("user_id") else None
            context["formula_result"] = await orch._build_response(
                query, mock_steps, user_id=_wf_user_id, token_usage=_wf_token_usage,
            )
            # P3-B-usage 下沉采集：报告阶段（辨证 LLM）的真实 token 用量经统一
            # 的 _merge_token_usage 累加进 context["_token_usage"]，与 _execute_stage
            # 的阶段级采集走同一合并路径，避免双写/重复计数。仍保留
            # context["_token_usage"] 键以向后兼容既有读取方。
            self._merge_token_usage(context, _wf_token_usage)

            # 报告生成阶段直接使用 orchestrator 输出的完整五段式报告
            report = context["formula_result"]
            context["report"] = report

            return {"success": True, "output": {"report_length": len(report)}}
        except Exception as e:
            logger.warning(f"报告生成失败: {e}", exc_info=True)
            # 降级：手动构建最小报告
            parts = ["## 配方设计方案\n\n"]
            if "formula_data" in context:
                fdata = context["formula_data"]
                herbs = fdata.get("data", [])
                if herbs:
                    parts.append("### 推荐配方\n")
                    for h in herbs[:10]:
                        if isinstance(h, dict):
                            parts.append(
                                f"- {h.get('name','')} "
                                f"{h.get('dosage','')} "
                                f"({h.get('role','')})\n"
                            )
            context["report"] = "\n".join(parts)
            # P1-B1：保持 success=True（不中止整个工作流，降级报告仍可交付），
            # 但将 error/degraded 写入 output 透明暴露，不再掩盖故障。
            return {
                "success": True,
                "output": {
                    "report_length": len(context["report"]),
                    "degraded": True,
                    "error": str(e),
                },
            }

    async def _stage_final_answer(
        self, execution: WorkflowExecution
    ) -> Dict[str, Any]:
        """最终答案阶段（输出安全检查）"""
        response = execution.shared_context.get("report", "")
        if not response:
            response = execution.shared_context.get("formula_result", "任务完成")

        output_result = check_output(response)
        execution.final_response = (
            output_result.sanitized_text if not output_result.is_safe else response
        )
        return {"success": True, "output": {"length": len(execution.final_response)}}

    def _build_final_response(self, execution: WorkflowExecution) -> str:
        """构建最终响应"""
        ctx = execution.shared_context
        parts = [f"## 针对你的需求：{execution.user_query}\n"]

        # 优先使用 report（已包含完整五段式输出）
        if "report" in ctx and ctx["report"]:
            return ctx["report"]

        if "formula_result" in ctx:
            parts.append("### 推荐配方\n")
            parts.append(ctx["formula_result"])
            parts.append("\n")

        if "compliance_result" in ctx:
            cr = ctx["compliance_result"]
            parts.append("### 合规检查结果\n")
            parts.append(f"评分: {cr['score']} | 状态: {cr['status']}\n")

        return "\n".join(parts)

    def get_execution(self, execution_id: str) -> Optional[WorkflowExecution]:
        """查询执行记录（当前进程内存态）。

        P1-4：execute 完成后记录已持久化到 `ai_agent_workflow_executions`，
        且本进程 `self._executions` 必然已含该记录，故同进程查询命中内存。
        跨进程/重启后的读取请使用 `get_execution_async`（回退读表）。
        """
        return self._executions.get(execution_id)

    def list_executions(self, limit: int = 10) -> List[WorkflowExecution]:
        """列出最近的执行记录"""
        items = list(self._executions.values())[-limit:]
        return sorted(
            items,
            key=lambda e: e.started_at or datetime.min.replace(tzinfo=timezone.utc),
            reverse=True,
        )

    def clear_executions(self) -> None:
        """清空内存态执行记录（读缓存）。

        P1-4：执行记录已持久化到表（DB 权威），内存仅作读缓存。
        清空后 `get_execution` 同进程未命中，`get_execution_async` 会回退读表。
        """
        self._executions.clear()


# ── 全局单例 ───────────────────────────────────────────────────────────

_engine: Optional[WorkflowEngine] = None


def get_workflow_engine() -> WorkflowEngine:
    """获取全局 WorkflowEngine 单例"""
    global _engine
    if _engine is None:
        _engine = WorkflowEngine()
    return _engine
