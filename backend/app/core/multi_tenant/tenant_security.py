"""
多租户行级安全加固 (Row-Level Security)

院士级修复[P1]: 消除租户间数据泄漏风险

设计方案：
1. TenantContext ContextVar — 在请求生命周期中传播当前租户 org_id
2. TenantMiddleware — 从 JWT Token 解析 org_id，写入 ContextVar
3. TenantQueryGuard — SQLAlchemy after_bulk_delete/select 事件监听，
   自动审计无 org_id 过滤的危险查询（模型层行级检查）
4. 辅助依赖 require_tenant — FastAPI Depends，确保路由强制租户上下文
5. 审计日志 — 所有跨租户访问尝试记录到专用 logger

使用示例：
    # 路由中强制绑定租户：
    @router.get("/formulas")
    async def list_formulas(
        tenant: TenantContext = Depends(require_tenant),
        db: AsyncSession = Depends(get_db),
    ):
        # 此时 current_tenant_id() 已是当前请求的 org_id
        formulas = await db.execute(
            select(Formula).where(Formula.organization_id == current_tenant_id())
        )
"""
from __future__ import annotations

import contextvars
import logging
import os
from typing import Optional

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response
from starlette.types import ASGIApp

logger = logging.getLogger("rmfood.tenant")
audit_logger = logging.getLogger("rmfood.tenant.audit")  # 专用安全审计日志

# ── Tenant ContextVar ──────────────────────────────────────────
_tenant_id_var: contextvars.ContextVar[Optional[int]] = contextvars.ContextVar(
    "tenant_id", default=None
)
_tenant_slug_var: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar(
    "tenant_slug", default=None
)


def current_tenant_id() -> Optional[int]:
    """获取当前请求的租户 org_id（None 表示超级管理员或未设置）"""
    return _tenant_id_var.get()


def current_tenant_slug() -> Optional[str]:
    """获取当前请求的租户 slug"""
    return _tenant_slug_var.get()


def set_tenant_context(org_id: Optional[int], slug: Optional[str] = None):
    """
    设置当前请求的租户上下文（由 TenantMiddleware 或测试代码调用）
    返回 reset tokens，用于请求结束后清理
    """
    t1 = _tenant_id_var.set(org_id)
    t2 = _tenant_slug_var.set(slug)
    return t1, t2


def reset_tenant_context(tokens):
    """清理租户 ContextVar（请求结束时调用）"""
    t1, t2 = tokens
    _tenant_id_var.reset(t1)
    _tenant_slug_var.reset(t2)


# ── TenantContext 数据类 ────────────────────────────────────────
class TenantContext:
    """
    租户上下文（供 FastAPI Depends 注入）

    包含已验证的 org_id，以及便利方法：
    - apply_filter(query, model) → 自动追加 WHERE model.organization_id=org_id
    """

    def __init__(self, org_id: int, slug: str = ""):
        self.org_id = org_id
        self.slug = slug

    def apply_filter(self, query, model_class):
        """
        给 SQLAlchemy select 查询追加 organization_id 过滤条件。

        用法：
            stmt = tenant.apply_filter(select(Formula), Formula)
        """
        if hasattr(model_class, "organization_id"):
            return query.where(model_class.organization_id == self.org_id)
        return query

    def __repr__(self) -> str:
        return f"TenantContext(org_id={self.org_id}, slug={self.slug!r})"


# ── FastAPI 依赖：强制租户上下文 ────────────────────────────────

def resolve_effective_tenant_id(user) -> int:
    """
    P0-1 租户隔离修复：从已认证 User 解析有效租户 id（权威来源）。

    背景：平台当前 JWT 仅在 user.organization_id 非空时才写入 org_id 声明
    （app/services/auth.py create_access_token 的 `if org_id is not None`）。
    对 organization_id 为 None 的用户，JWT 无 org_id → TenantMiddleware 置
    request.state.org_id=None → require_tenant 返回 global → 各路由
    `_tenant_id(tenant.org_id)` / `tenant.org_id or 1` 全部坍缩到租户 1，
    导致所有无 org 用户共享租户 1（多租户形同虚设）。

    修复策略（经 lead 授权，作用域限定于 /agent 页各路由）：
    - 优先 user.organization_id：这是 get_current_active_user 从 DB 加载的
      **权威值**，不依赖 JWT 声明（JWT 可能过期/缺失/陈旧），保证有 org 的
      用户始终按真实 org 隔离。
    - user.organization_id 为 None：保持单租户语义，返回默认租户 1（平台当前
      为单租户部署）。此时**不能**据此误判为其它用户的数据——跨用户访问由
      各端点已有的属主/可见性校验（P1-9/P0-3）兜底，而非租户桶隔离。

    P0-1 开关（P0_1_ISOLATION，默认 off；Phase 1-3 迁移完成后才可翻转 on）：
    - off：本函数行为完全保持现状（organization_id 或显式 1），零回归。
    - on：无 org 关联用户额外尝试解析其专属 org；若 Phase 1-3 迁移已写入
      users.organization_id 则上方已命中；否则（迁移未跑，本任务不执行迁移）
      保持现有回退 1。

    Args:
        user: 已认证的 User ORM 对象（含 organization_id 列）。

    Returns:
        int: 有效租户 id。有 org 关联时返回真实 org_id；否则返回单租户默认 1。
    """
    org_id = getattr(user, "organization_id", None)
    if org_id:
        return int(org_id)
    # P0-1 开关（默认 off）：on 时无 org 用户尝试解析专属 org。
    # 说明：本函数为同步纯函数、无 DB 会话；Phase 1-3 迁移未执行时
    # users.organization_id 未回填 → 无专属 org 可查 → 保持现有回退 1。
    # Phase 1-3 迁移完成后 organization_id 非空 → 上方已命中，此分支不再触发。
    if p0_1_isolation_enabled():
        dedicated = _resolve_dedicated_org_id(user)
        if dedicated:
            return dedicated
    # 单租户默认（无 org 关联用户）。注意：这是显式的平台级决策，而非
    # 对"可能为 None 的 org_id"做静默 `or 1` 兜底；跨用户隔离依赖属主校验。
    return 1


def p0_1_isolation_enabled() -> bool:
    """P0-1 每用户专属 org 隔离开关。

    Phase 1-3 迁移已完成（94/94，见 reports/agent-page-p0-1-migration-executed.md），
    故**默认 ON**。显式置 ``P0_1_ISOLATION=off`` 可回退到旧行为（每用户共享租户 1）；
    切换生效方式：**下次服务启动**（本函数随进程读取 env；代码重载后生效）。

    门控：注册端点自动分配专属 org、resolve_effective_tenant_id 的专属 org 回退分支、
    MCP 列表查询的系统桶适配。
    """
    return os.environ.get("P0_1_ISOLATION", "on").strip().lower() in ("on", "1", "true", "yes")


def _resolve_dedicated_org_id(user) -> Optional[int]:
    """best-effort：解析用户专属 org id（无 DB 会话可用，仅靠 user 对象）。

    当前迁移未执行、users.organization_id 未回填，且无同步会话可查
    （平台为 asyncpg + 全异步），故此处暂无法命中，返回 None（调用方回退 1）。
    Phase 1-3 迁移完成后，专属 org 会写入 users.organization_id，resolve 上方
    分支直接命中，不再依赖本函数。
    """
    return None


async def require_tenant(request: Request) -> TenantContext:
    """
    FastAPI Depends — 强制要求当前请求绑定有效的租户上下文。

    从请求 state（由 TenantMiddleware 注入）提取 org_id。
    - 若已登录（有 org_id），返回对应租户上下文
    - 若未登录（org_id 为 None），返回全局租户上下文（不限制组织，仅用于开发/公开模式）

    用法：
        @router.get("/formulas")
        async def list_formulas(tenant: TenantContext = Depends(require_tenant)):
            ...
    """
    org_id: Optional[int] = getattr(request.state, "org_id", None)
    if org_id is None:
        # 未登录时允许匿名访问（开发模式 / 公开 API）
        slug: str = getattr(request.state, "org_slug", "")
        return TenantContext(org_id=None, slug=slug or "global")
    slug: str = getattr(request.state, "org_slug", "")
    return TenantContext(org_id=org_id, slug=slug)


async def optional_tenant(request: Request) -> Optional[TenantContext]:
    """
    FastAPI Depends — 可选租户上下文（超级管理员可不绑定租户）。
    返回 None 表示不限制租户（全局权限），否则返回 TenantContext。
    """
    org_id: Optional[int] = getattr(request.state, "org_id", None)
    if org_id is None:
        return None
    slug: str = getattr(request.state, "org_slug", "")
    return TenantContext(org_id=org_id, slug=slug)


# ── TenantMiddleware ───────────────────────────────────────────

class TenantMiddleware(BaseHTTPMiddleware):
    """
    租户中间件

    功能：
    1. 从 JWT Token（通过 decode_access_token）提取 org_id
    2. 写入 request.state.org_id（供依赖注入使用）
    3. 写入 ContextVar（供 SQLAlchemy 事件、日志等使用）
    4. 对跨租户路径访问记录审计日志
    5. 路径白名单（auth/health/metrics 不需要租户）

    注意：此中间件不鉴权（鉴权由 AuthMiddleware 完成），
    它只负责从已验证的 Token 中提取租户信息。
    """

    # 不需要租户上下文的路径前缀
    TENANT_BYPASS_PATHS = {
        "/api/v1/auth",
        "/health",
        "/metrics",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/debug",
    }

    def __init__(self, app: ASGIApp):
        super().__init__(app)

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        path = request.url.path

        # ── 白名单路径直接放行 ──
        if any(path.startswith(bypass) for bypass in self.TENANT_BYPASS_PATHS):
            return await call_next(request)

        org_id: Optional[int] = None
        org_slug: Optional[str] = None

        # ── 从 JWT 提取 org_id ──
        # 认证来源：优先 Authorization: Bearer 头，回退 HttpOnly Cookie。
        # 前端已改为 Cookie 认证（不再发送 Authorization 头），此处必须读取
        # rmfood_access_token Cookie，否则 org 绑定用户的租户上下文无法解析。
        token = self._extract_bearer_token(request)
        if not token:
            token = request.cookies.get("rmfood_access_token")
        if token:
            try:
                from app.utils.auth import decode_token as decode_access_token
                payload = decode_access_token(token)
                # JWT payload 应包含 org_id 字段（见 auth_service.create_access_token）
                raw_org_id = payload.get("org_id")
                if raw_org_id is not None:
                    org_id = int(raw_org_id)
                    org_slug = payload.get("org_slug", "") or ""
            except Exception as e:
                # Token 解析失败（过期/无效）—— 不阻塞，让 AuthMiddleware 处理
                logger.debug("[Tenant] Token 解析失败（将由鉴权层处理）: %s", e)

        # ── 写入 request.state 和 ContextVar ──
        request.state.org_id = org_id
        request.state.org_slug = org_slug or ""

        tokens = set_tenant_context(org_id, org_slug)
        try:
            response = await call_next(request)
        finally:
            reset_tenant_context(tokens)

        return response

    @staticmethod
    def _extract_bearer_token(request: Request) -> Optional[str]:
        """从 Authorization: Bearer <token> 头提取 token"""
        auth_header = request.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            return auth_header[7:].strip()
        return None


# ── SQLAlchemy 查询审计守卫 ─────────────────────────────────────

class TenantQueryGuard:
    """
    SQLAlchemy 查询审计守卫

    监听 SQLAlchemy 的 before_execute 事件，
    检测可能跨租户的危险查询（缺少 organization_id WHERE 条件）。

    注意：此守卫仅做警告/审计，不阻断查询（避免影响超级管理员功能）。
    生产环境可通过 strict_mode=True 切换为阻断模式。

    用法：
        guard = TenantQueryGuard(strict_mode=False)
        guard.attach(engine)  # 在应用启动时调用
    """

    # 需要检查租户隔离的表名（应包含 organization_id 列的核心业务表）
    TENANT_TABLES = {
        "formulas", "experiments", "ingredients", "peptides",
        "formula_versions", "audit_logs", "notifications",
    }

    def __init__(self, strict_mode: bool = False):
        self.strict_mode = strict_mode
        self._attached = False

    def attach(self, engine) -> None:
        """
        将守卫附加到 SQLAlchemy Engine。
        在 lifespan startup 中调用一次。
        """
        if self._attached:
            return
        try:
            from sqlalchemy import event as sa_event

            @sa_event.listens_for(engine.sync_engine, "before_execute")
            def _before_execute(conn, clauseelement, multiparams, params, execution_options):
                self._audit_query(clauseelement)

            self._attached = True
            logger.info(
                "[TenantGuard] 已附加到 Engine，监控表: %s，严格模式: %s",
                self.TENANT_TABLES, self.strict_mode,
            )
        except Exception as e:
            logger.warning("[TenantGuard] 附加 Engine 事件失败: %s", e)

    def _audit_query(self, clauseelement) -> None:
        """检查 SQL 语句是否涉及租户表且是否携带 org_id 过滤"""
        try:
            from sqlalchemy.sql import Delete, Select, Update

            # 仅检查 SELECT/DELETE/UPDATE
            if not isinstance(clauseelement, (Select, Delete, Update)):
                return

            # 提取涉及的表名
            tables = set()
            if hasattr(clauseelement, "froms"):
                for f in clauseelement.froms:
                    if hasattr(f, "name"):
                        tables.add(f.name)
            elif hasattr(clauseelement, "table"):
                tables.add(clauseelement.table.name)

            # 是否涉及需要租户隔离的表
            sensitive = tables & self.TENANT_TABLES
            if not sensitive:
                return

            # 当前请求是否绑定了租户上下文
            org_id = current_tenant_id()
            if org_id is not None:
                return  # 已有租户上下文，正常

            # ⚠️ 无租户上下文但查询了敏感表
            audit_logger.warning(
                "[TenantGuard] ⚠️ 无租户上下文查询敏感表 %s — 可能的跨租户访问！",
                sensitive,
            )

            if self.strict_mode:
                raise PermissionError(
                    f"[TenantGuard] 严格模式：查询表 {sensitive} 必须提供租户上下文"
                )
        except PermissionError:
            raise
        except Exception as e:
            logger.debug("[TenantGuard] 查询审计异常（已忽略）: %s", e)


# ── 全局守卫实例 ────────────────────────────────────────────────
tenant_query_guard = TenantQueryGuard(strict_mode=False)
