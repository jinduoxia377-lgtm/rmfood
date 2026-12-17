"""
RMFOOD 项目测试配置

提供统一的模块路径和 pytest 插件配置，确保所有测试文件可以正常导入。
关键：确保模块只从主仓库加载，避免工作树路径冲突。
"""
# 让所有类型注解变为字符串（运行期不求值），从而无需在顶层 import 重依赖
# （如 sqlalchemy.ext.asyncio.AsyncSession）即可在注解中引用它们。
from __future__ import annotations

import os
import sys
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    # 仅类型检查期导入，运行期不加载 sqlalchemy（配合 __future__ annotations，
    # db_session/create_user/create_formula 的 AsyncSession 注解无需运行期 import）。
    from sqlalchemy.ext.asyncio import AsyncSession

# 清除工作树路径（避免模块从多个位置加载导致 SQLAlchemy metadata 冲突）
sys.path = [p for p in sys.path if "worktrees" not in p and ".claude" not in p and p != ""]

# 设置项目根目录（基于本文件位置动态推导：conftest 在 backend/tests/，上两级=项目根，
#  在 worktree 下自动指向 worktree 根，避免硬编码主仓库路径）
_PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_BACKEND_DIR = os.path.join(_PROJECT_ROOT, "backend")

# 添加路径（backend 必须在 app 之前，因为 app 是 backend 的子包）
if _PROJECT_ROOT not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT)
# 配置 chromadb 在测试环境中静默
os.environ.setdefault("CHROMA_NO_TELEMETRY", "1")

# 自助注册端点（/api/v1/auth/register）生产默认关闭（见 core/config.py
# self_registration_enabled）。后端测试大量通过该端点造用户，故测试期统一开启，
# 保持既有测试行为不变；此设置不影响生产（生产需显式配置该变量才开启）。
os.environ.setdefault("AUTH_SELF_REGISTRATION", "on")

# 在导入任何模型前先加载 base，确保 SQLAlchemy metadata 唯一
# ── 共享测试夹具 ───────────────────────────────────────────────────
import pytest  # noqa: E402


@pytest.fixture()
def client():
    """创建 FastAPI TestClient，不启动实际服务器。"""
    from fastapi.testclient import TestClient

    import app.models.base  # noqa: F401 - 确保模型先于路由加载、metadata 唯一
    from app.main import create_app
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def async_client():
    """创建异步 FastAPI TestClient。"""
    from httpx import ASGITransport, AsyncClient

    import app.models.base  # noqa: F401 - 确保模型先于路由加载、metadata 唯一
    from app.main import create_app
    app = create_app()
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.fixture()
def app():
    """返回未绑定的 FastAPI app 实例。"""
    import app.models.base  # noqa: F401 - 确保模型先于路由加载、metadata 唯一
    from app.main import create_app
    app = create_app()
    # 测试环境：绕过 JWT 认证，直接返回 mock 用户
    from unittest.mock import MagicMock

    from app.api.deps import get_current_active_user, get_current_user
    from app.models import User

    async def mock_get_current_user():
        user = MagicMock(spec=User)
        user.id = 1
        user.username = "test_researcher"
        user.email = "test@example.com"
        user.role = "researcher"
        user.is_active = True
        return user

    async def mock_get_active_user():
        return await mock_get_current_user()

    app.dependency_overrides[get_current_user] = mock_get_current_user
    app.dependency_overrides[get_current_active_user] = mock_get_active_user
    return app


@pytest.fixture()
def researcher_headers():
    """研究者角色的认证头。"""
    return {"Authorization": "Bearer researcher_test_token"}


@pytest.fixture()
def admin_headers():
    """管理员角色的认证头。"""
    return {"Authorization": "Bearer admin_test_token"}


# ── 数据库会话夹具（迁移自 conftest_db.py，供 tests/unit 使用） ──────────
from typing import AsyncGenerator  # noqa: E402

# 各测试文件中固定使用的测试用户名（服务直接注册/创建用户时无法通过 create_user
# 夹具清理，需在会话级预先删除上次运行可能残留的数据）
_TEST_USERNAMES = [
    "newuser", "existing", "user1", "user2", "user3", "loginuser", "changepw",
    "refreshuser", "meuser", "getuser", "findme", "upduser", "deactivate",
    "alice", "bob", "researcher1", "admin1", "formulator", "owner", "listuser",
    "filteruser", "searchuser", "inactive", "testuser", "wrongpw", "listcreator",
    "pageuser", "fieldcreator", "createuser", "minimaluser", "nonameuser",
    "emptyuser", "getcreator", "notfounduser", "badiduser",
]


def _is_db_connection_error(exc: BaseException) -> bool:
    """判断异常是否为数据库连接被重置/不可达类错误（用于连接池抖动的重试+skip）。"""
    # asyncpg 的连接类错误
    try:
        import asyncpg  # noqa: WPS433
        if isinstance(
            exc,
            (
                asyncpg.ConnectionDoesNotExistError,
                asyncpg.InterfaceError,
                asyncpg.PostgresConnectionError,
            ),
        ):
            return True
    except Exception:  # noqa: BLE001 - asyncpg 未安装时忽略
        pass
    # SQLAlchemy 包装后的连接错误 + Windows socket 复位
    name = type(exc).__name__
    if name in (
        "ConnectionDoesNotExistError",
        "ConnectionResetError",
        "ConnectionError",
        "InterfaceError",
        "DBAPIError",
    ):
        msg = str(exc).lower()
        if any(
            kw in msg
            for kw in (
                "connection was closed",
                "connectionreseterror",
                "winerror 64",
                "specified network name",
                "连接不再可用",
                "referenced an connection",
                "no more connections",
                "connect",
            )
        ):
            return True
    # OSError with WinError 64 文本
    if isinstance(exc, OSError):
        return "winerror 64" in str(exc).lower() or "network name" in str(exc).lower()
    return False


@pytest.fixture(scope="function")
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """获取真实数据库会话

    Windows 下 asyncpg 连接池偶发被重置（ConnectionResetError WinError 64 /
    ConnectionDoesNotExistError，见 ADR-046），表现为批量跑测试时个别用例在
    setup 阶段 ERROR。这里做一次重试（换新连接重跑预清理）；若重试后数据库
    仍不可达，则优雅 skip（而非 ERROR）——依赖真实 DB 的集成测试在无可用连接
    时跳过、连接健康时照常运行。
    """
    from app.core.database.session import get_db

    last_conn_error: BaseException | None = None
    yielded = False
    for attempt in range(2):  # 最多尝试两次（第二次用全新连接）
        try:
            async for session in get_db():
                # 清理上次运行残留的固定用户名测试数据，保证测试可重复执行
                from sqlalchemy import delete, select

                from app.models import ApiKey, Organization, OrganizationMember
                from app.models.user_model import User

                # 先清理这些测试用户名拥有的组织，及其对 organizations 无级联的下游行
                # （organizations.owner_id 在 DB 层有真实外键 fk_organizations_owner_id_users，
                #  organization_members / api_keys 对 organizations 也无 ondelete 级联；
                #  若上次运行异常退出留下 org，会在此处删除用户时触发 FK 违规阻塞所有 db 测试）
                sweep_user_ids = (
                    await session.execute(
                        select(User.id).where(User.username.in_(_TEST_USERNAMES))
                    )
                ).scalars().all()
                if sweep_user_ids:
                    org_ids = (
                        await session.execute(
                            select(Organization.id).where(
                                Organization.owner_id.in_(sweep_user_ids)
                            )
                        )
                    ).scalars().all()
                    if org_ids:
                        await session.execute(
                            delete(ApiKey).where(ApiKey.organization_id.in_(org_ids))
                        )
                        await session.execute(
                            delete(OrganizationMember).where(
                                OrganizationMember.organization_id.in_(org_ids)
                            )
                        )
                        await session.execute(
                            delete(Organization).where(Organization.id.in_(org_ids))
                        )
                    # 清理这些用户作为普通成员的关联行
                    await session.execute(
                        delete(OrganizationMember).where(
                            OrganizationMember.user_id.in_(sweep_user_ids)
                        )
                    )

                await session.execute(
                    delete(User).where(User.username.in_(_TEST_USERNAMES))
                )
                await session.flush()
                yielded = True
                yield session
                return
        except Exception as e:  # noqa: BLE001 - 仅识别连接类错误
            if yielded:
                # 已进入测试体后的错误原样抛出（不重试、避免二次 yield）
                raise
            if _is_db_connection_error(e):
                last_conn_error = e
                continue  # 尚未 yield：换新连接重试一次
            raise  # 非连接类错误（如真实 FK/断言）原样抛出
    # 两次均因连接问题失败 → 优雅跳过依赖真实 DB 的测试
    pytest.skip(
        f"PostgreSQL 连接不可用（连接池被重置），跳过需真实 DB 的集成测试: "
        f"{type(last_conn_error).__name__ if last_conn_error else 'unknown'}"
    )


@pytest.fixture
async def create_user(db_session: AsyncSession):
    """在数据库中创建用户

    使用方式:
        user = await create_user(username="alice", role=UserRole.ADMIN)
    """
    from app.models.enums import UserRole
    from app.models.user_model import User
    from app.utils.auth import get_password_hash

    async def _create(
        username: str = "testuser",
        email: str = None,
        password: str = "TestPassword123!",
        full_name: str = "测试用户",
        role: UserRole = UserRole.RESEARCHER,
        is_active: bool = True,
        **kwargs,
    ) -> User:
        if email is None:
            email = f"{username}@test.com"
        # 清理同名/同邮箱的残留数据（上次运行异常退出可能未清理），保证测试可重复执行
        from sqlalchemy import delete
        await db_session.execute(
            delete(User).where((User.username == username) | (User.email == email))
        )
        await db_session.flush()
        user = User(
            username=username,
            email=email,
            hashed_password=get_password_hash(password),
            full_name=full_name,
            role=role,
            is_active=is_active,
            **kwargs,
        )
        db_session.add(user)
        await db_session.flush()
        return user
    return _create


@pytest.fixture
async def create_formula(db_session: AsyncSession):
    """在数据库中创建配方

    使用方式:
        formula = await create_formula(name="养气配方", creator_id=user.id)
    """
    from app.models.enums import FormulaStatus
    from app.models.formula import Formula

    _counter = [0]

    async def _create(
        name: str = "测试配方",
        description: str = "测试配方描述",
        creator_id: int = 1,
        status: FormulaStatus = FormulaStatus.DRAFT,
        code: str = None,
        **kwargs,
    ) -> Formula:
        if code is None:
            _counter[0] += 1
            code = f"RMF-TEST-{_counter[0]:04d}"
        formula = Formula(
            name=name,
            code=code,
            description=description,
            creator_id=creator_id,
            status=status,
            version=1,
            target_effects=["补气"],
            composition={"ingredients": [{"name": "人参", "percentage": 100}]},
            **kwargs,
        )
        db_session.add(formula)
        await db_session.flush()
        return formula
    return _create


def pytest_configure(config: "pytest.Config") -> None:
    """Register the session-end test-user/bot sweep (atexit-based,
    runs after pytest-asyncio closes its main event loop).

    直接调用 conftest_clean_users.pytest_configure 把 atexit 钩子挂上——
    仅 import 模块不会自动注册 pytest hook（pytest 只扫描 conftest.py 文件本身）。
    """
    # 注册测试中使用的自定义标记（配合 pytest.ini 的 --strict-markers）
    config.addinivalue_line("markers", "api: API-related tests")
    config.addinivalue_line("markers", "performance: performance-related tests")
    config.addinivalue_line("markers", "ray: Ray cluster tests")
    config.addinivalue_line("markers", "security: security-related tests")

    import tests.conftest_clean_users as _ccu
    _ccu.pytest_configure(config)


def pytest_sessionfinish(session, exitstatus) -> None:
    """在解释器关闭前执行测试用户/机器人清理。

    仅依赖 atexit 会在解释器终结阶段触发
    「cannot schedule new futures after interpreter shutdown」噪音。
    这里在 pytest 会话结束时（事件循环仍可新建）提前执行一次，
    atexit 注册的清理函数仍保留作为兜底（_SWEPT 标志保证只跑一次）。
    """
    import tests.conftest_clean_users as _ccu
    _ccu._run_sweep()
