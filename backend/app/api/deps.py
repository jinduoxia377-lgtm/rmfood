"""RMFOOD API 依赖注入（增强版）

功能:
- 数据库会话管理
- JWT Token认证（支持黑名单）
- 用户状态检查（活跃/禁用）
- 角色权限控制
- 细粒度权限检查（基于权限字符串）
- 可选认证（公开端点但可获取用户信息）

使用示例:
```python
# 必须认证
@router.get("/protected")
async def protected_route(user: User = Depends(get_current_active_user)):
    return {"user": user.username}

# 需要特定角色
@router.get("/admin")
async def admin_route(user: User = Depends(require_role(UserRole.ADMIN))):
    return {"admin": user.username}

# 需要特定权限
@router.get("/data")
async def data_route(user: User = Depends(require_permissions(["data:read"]))):
    return {"data": "sensitive data"}
```
"""
import logging
from typing import Annotated, List, Optional

from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.database.session import get_db
from ..models.enums import UserRole
from ..models.user_model import User
from ..utils.auth import decode_token

logger = logging.getLogger(__name__)


security = HTTPBearer(
    auto_error=False,  # 允许未提供Token的情况（用于可选认证）
)


async def get_db_session() -> AsyncSession:
    """获取数据库会话"""
    async for session in get_db():
        yield session


async def get_current_user(
    request: Request,
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(security)],
    db: Annotated[AsyncSession, Depends(get_db_session)]
) -> Optional[User]:
    """
    获取当前认证用户（可选认证，支持 Authorization header 和 HttpOnly Cookie）

    - 如果提供了有效的Token，返回用户对象
    - 如果未提供Token或Token无效，返回None
    - 用于需要可选认证的端点（如公开API但登录后可看到更多信息）
    """
    # 优先从 Authorization header 获取 token
    token: Optional[str] = None
    if credentials is not None:
        token = credentials.credentials

    # 如果 header 中没有，从 Cookie 中获取
    if not token:
        token = request.cookies.get("rmfood_access_token")

    if not token:
        return None

    try:
        payload = decode_token(token)

        if not payload:
            logger.warning("无效的访问令牌")
            return None

        # 验证Token类型（必须是access token）
        if payload.get("type") != "access":
            logger.warning(f"错误的Token类型: {payload.get('type')}")
            return None

        user_id = payload.get("sub")
        if not user_id:
            logger.warning("令牌格式无效：缺少sub字段")
            return None

        result = await db.execute(select(User).where(User.id == int(user_id)))
        user = result.scalar_one_or_none()

        if user is None:
            logger.warning(f"用户不存在 (ID={user_id})")
            return None

        if not user.is_active:
            logger.warning(f"用户已被禁用 (ID={user_id})")
            return None

        # 写入 request.state，供 AuditMiddleware 记录「谁」在操作（此前无人写入，
        # 导致 HTTP 审计 uid/username 恒为 None）。
        try:
            request.state.user_id = user.id
            request.state.username = user.username
            request.state.user_role = getattr(user, "role", None)
        except Exception:
            pass

        return user

    except HTTPException as e:
        # Token无效或过期，但这是可选认证，所以返回None
        logger.debug(f"认证失败（可选）: {e.detail}")
        return None
    except Exception as e:
        logger.error(f"获取当前用户时发生异常: {e}")
        return None


async def get_current_active_user(
    current_user: Annotated[Optional[User], Depends(get_current_user)]
) -> User:
    """
    获取当前活跃用户（必须认证）

    如果用户未认证或被禁用，抛出401/403异常
    用于需要强制认证的端点
    """
    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未提供有效的认证令牌",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="账户已被禁用，请联系管理员"
        )

    return current_user


async def require_user(
    current_user: Annotated[Optional[User], Depends(get_current_user)]
) -> User:
    """严格认证依赖：未登录/令牌无效 → 401（带 WWW-Authenticate: Bearer）。

    为什么不能直接复用 get_current_user：
    - get_current_user 的 HTTPBearer 是 auto_error=False 的**可选认证**，匿名/无效令牌
      一律返回 None 而不是抛错。若端点写 `current_user: User = Depends(get_current_user)`
      再自行 `if current_user is None`，任何漏判都等于"假鉴权"。
    - 本依赖把"必须登录"做成显式、可复用、可被测试覆盖的单点（P0 泄漏收口用）。

    行为（与 get_current_active_user 等价，但作为严格语义的独立入口保留）：
    - 无 Authorization/Cookie 令牌、令牌无效/过期、用户不存在/已禁用 → 401 + Bearer 挑战；
    - 已登录且 is_active → 返回 User。
    """
    if current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="需要登录后访问",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return current_user


def require_role(*required_roles):
    """
    角色权限装饰器工厂

    用于限制特定角色才能访问的端点

    Args:
        *required_roles: 允许的角色列表（支持 UserRole 枚举或字符串）

    Returns:
        依赖注入函数
    """
    # Normalize string roles to enum values
    normalized = []
    for r in required_roles:
        if isinstance(r, str):
            try:
                normalized.append(UserRole(r))
            except ValueError:
                normalized.append(r)
        else:
            normalized.append(r)

    async def role_checker(
        current_user: Annotated[User, Depends(get_current_active_user)]
    ) -> User:
        # ADMIN 角色拥有所有权限
        if current_user.role == UserRole.ADMIN:
            return current_user

        user_role = current_user.role
        if isinstance(user_role, str):
            try:
                user_role = UserRole(user_role)
            except ValueError:
                pass

        if user_role not in normalized:
            role_names = [r.value if hasattr(r, 'value') else str(r) for r in normalized]
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "error_code": "INSUFFICIENT_ROLE",
                    "message": f"权限不足，需要以下角色之一: {', '.join(role_names)}",
                    "current_role": user_role.value if hasattr(user_role, 'value') else str(user_role),
                }
            )
        return current_user

    return role_checker


def require_permissions(permissions: List[str]):
    """
    细粒度权限检查装饰器工厂

    基于权限字符串进行细粒度控制（RBAC增强版）
    权限格式: "resource:action" (例如: "formula:create", "user:read")

    Args:
        permissions: 需要的权限列表（满足其一即可）

    Returns:
        依赖注入函数

    示例:
        @router.post("/formulas")
        async def create_formula(
            user: User = Depends(require_permissions(["formula:create"]))
        ):
            ...
    """
    async def permission_checker(
        current_user: Annotated[User, Depends(get_current_active_user)]
    ) -> User:
        # ADMIN 角色拥有所有权限
        if current_user.role == UserRole.ADMIN:
            return current_user

        # 从用户的preferences中读取自定义权限（如果有的话）
        # 这里可以根据实际业务逻辑调整
        user_permissions = _get_user_permissions(current_user)

        # 检查是否拥有所需权限
        has_permission = any(perm in user_permissions for perm in permissions)

        if not has_permission:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "error_code": "PERMISSION_DENIED",
                    "message": f"权限不足，需要以下权限之一: {', '.join(permissions)}",
                    "hint": "请联系管理员分配相应权限",
                }
            )

        return current_user

    return permission_checker


def _get_user_permissions(user: User) -> List[str]:
    """
    获取用户的权限列表

    根据角色映射到具体权限（可根据业务需求扩展）

    Args:
        user: 用户对象

    Returns:
        List[str]: 权限字符串列表
    """
    # 基于角色的默认权限映射
    role_permission_map = {
        UserRole.GUEST: [
            "formula:read",
            "experiment:read",
        ],
        UserRole.RESEARCHER: [
            "formula:read", "formula:create", "formula:update",
            "experiment:read", "experiment:create", "experiment:update",
            "ingredient:read",
            "peptide:read",
        ],
        UserRole.FORMULATOR: [
            "formula:read", "formula:create", "formula:update", "formula:delete",
            "experiment:read", "experiment:create", "experiment:update", "experiment:delete",
            "ingredient:read", "ingredient:create", "ingredient:update",
            "peptide:read", "peptide:create",
        ],
        UserRole.REVIEWER: [
            "formula:read", "formula:review",
            "experiment:read", "experiment:review",
            "user:read",
            "audit:read",
            # 新闻：审核 + 发布 + 下线（REVIEWER 不写稿）
            "news:read", "news:update", "news:review", "news:publish",
        ],
        UserRole.EDITOR: [
            # 新闻编辑：写稿 + 提交审核；无审核/发布权限
            "news:create", "news:read", "news:update", "news:delete",
            "formula:read", "ingredient:read", "peptide:read",
        ],
        UserRole.ADMIN: [
            "*",  # 管理员拥有所有权限
        ],
    }

    base_permissions = role_permission_map.get(user.role, [])

    # 支持通过用户 preferences 字段添加额外权限
    if user.preferences and isinstance(user.preferences, dict):
        extra_permissions = user.preferences.get("extra_permissions", [])
        if isinstance(extra_permissions, list):
            base_permissions.extend(extra_permissions)

    return base_permissions


class DepsPaginationParams:
    """分页参数（deps 专用，避免与 schemas.base.PaginationParams 冲突）"""
    def __init__(
        self,
        page: int = Query(1, ge=1, description="页码"),
        page_size: int = Query(10, ge=1, le=100, description="每页条数")
    ):
        self.page = page
        self.page_size = page_size

# 向后兼容别名
PaginationParams = DepsPaginationParams


class FormulaFilterParams:
    """配方筛选参数（扩展版）"""
    def __init__(
        self,
        status: Optional[str] = Query(None, description="配方状态"),
        creator_id: Optional[int] = Query(None, description="创建者ID"),
        researcher_id: Optional[int] = Query(None, description="研究员ID（兼容别名）"),
        search: Optional[str] = Query(None, description="搜索关键词"),
        tags: Optional[str] = Query(None, description="标签ID逗号分隔"),
        category: Optional[str] = Query(None, description="分类ID逗号分隔"),
        effect_category: Optional[str] = Query(None, description="功效分类"),
        created_start: Optional[str] = Query(None, description="创建开始日期"),
        created_end: Optional[str] = Query(None, description="创建结束日期"),
        updated_start: Optional[str] = Query(None, description="更新开始日期"),
        updated_end: Optional[str] = Query(None, description="更新结束日期"),
        sort_field: Optional[str] = Query("updated_at", description="排序字段"),
        sort_order: Optional[str] = Query("desc", description="排序方向"),
        sort_field2: Optional[str] = Query(None, description="次排序字段"),
        sort_order2: Optional[str] = Query("asc", description="次排序方向"),
        favorites_only: Optional[bool] = Query(False, description="仅收藏"),
    ):
        self.status = status
        self.creator_id = creator_id or researcher_id
        self.researcher_id = researcher_id
        self.search = search
        self.tags = tags
        self.category = category
        self.effect_category = effect_category
        self.created_start = created_start
        self.created_end = created_end
        self.updated_start = updated_start
        self.updated_end = updated_end
        self.sort_field = sort_field
        self.sort_order = sort_order
        self.sort_field2 = sort_field2
        self.sort_order2 = sort_order2
        self.favorites_only = favorites_only


class ExperimentFilterParams:
    """实验筛选参数"""
    def __init__(
        self,
        status: Optional[str] = Query(None, description="实验状态"),
        researcher_id: Optional[int] = Query(None, description="研究员ID"),
        formula_id: Optional[int] = Query(None, description="配方ID"),
        search: Optional[str] = Query(None, description="搜索关键词"),
        sort_field: Optional[str] = Query("updated_at", description="排序字段"),
        sort_order: Optional[str] = Query("desc", description="排序方向 asc/desc")
    ):
        self.status = status
        self.researcher_id = researcher_id
        self.formula_id = formula_id
        self.search = search
        self.sort_field = sort_field
        self.sort_order = sort_order


# 常用依赖
CurrentUser = Annotated[User, Depends(get_current_active_user)]
DbSession = Annotated[AsyncSession, Depends(get_db_session)]

# 向后兼容的快捷别名（供 enterprise.py / main.py 等使用）
get_current_admin_user = require_role(UserRole.ADMIN)
admin_route = get_current_admin_user
