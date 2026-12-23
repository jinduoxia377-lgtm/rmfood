# 🟡 P3-5: 配置管理系统 - 多环境配置
# ======================================

"""
🟡 P3-5: 配置管理系统

提供企业级配置管理能力:
1. 🌍 多环境支持 - development / staging / production / test
2. 🔒 敏感信息隔离 - 敏感配置与环境变量分离
3. ⚙️ 配置热重载 - 无需重启应用即可更新配置
4. ✅ 配置校验 - 启动时验证必要配置
5. 📋 配置文档 - 自动生成配置说明
6. 🔍 配置加密 - 支持敏感字段加密存储
7. 📦 配置分层 - 默认配置 → 环境配置 → 运行时覆盖

使用方式:
    # 方式 1: Pydantic Settings（推荐）
    from app.core.config import settings

    database_url = settings.database.url
    log_level = settings.logging.level

    # 方式 2: 环境变量注入
    @app.on_event("startup")
    async def startup():
        setup_logging(
            service_name="rmfood",
            env=settings.app.env,
            log_level=settings.logging.level,
        )
"""

from __future__ import annotations

import logging
import os
import secrets
import time
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, computed_field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# 平台发布版本的单一事实源（ADR-038）。
# app.version 零依赖、不反向引用本模块，故不会产生循环导入。
from app.version import __version__ as platform_version

logger = logging.getLogger(__name__)

# Redis 可用性探测的短期缓存（秒）：(探测时刻 monotonic, 是否可用)
# 背景：`redis_available` 会在请求路径被同步调用
# （TenantMiddleware → decode_access_token → is_token_blacklisted）。
# Redis 不可达且不设超时时，redis-py 的 TCP connect 会阻塞到操作系统超时
# （Windows 单次实测可达 ~4s、负载下 ~21s），直接卡死整个 asyncio 事件循环，
# 表现为所有接口（含 /health、/docs）间歇性 20~140s 卡顿。
# 这里用「fail-fast 超时 + 负结果缓存」保证最坏只阻塞 ~200ms 且每 30s 至多一次。
_REDIS_AVAIL_CACHE_TTL_SECONDS = 30.0
_redis_avail_cache: Optional[tuple[float, bool]] = None


# ═════════════════════════════════════════════
# Helper: robust .env file path calculation
# ═════════════════════════════════════════════


def _get_env_file_path() -> str:
    """
    Get absolute path to .env file.

    This function handles the edge case where project paths contain
    non-ASCII characters (Chinese etc.) by using Path.resolve() which
    works reliably on Windows even with Unicode paths.

    Returns:
        Absolute path string to the .env file located in the project root.
    """
    from pathlib import Path

    # __file__ is this config.py's absolute path
    # Go up 2 levels to get to backend/ directory
    base_dir = Path(__file__).parents[2]
    env_path = base_dir / ".env"

    # Verify it exists (Path with Chinese chars should work fine with resolve())
    if env_path.exists():
        return str(env_path.resolve())

    # Fallback: try different locations
    fallbacks = [
        Path.cwd() / ".env",
        Path(os.getcwd()) / ".env",
    ]
    for fp in fallbacks:
        if fp.exists():
            return str(fp.resolve())

    raise RuntimeError(f"Cannot find .env file at expected location: {env_path} (using env vars only)")


# Try to get the path, fail early at module import if .env is missing
try:
    _ENV_FILE_PATH = _get_env_file_path()
    logger.debug("Using .env file: %s", _ENV_FILE_PATH)
except Exception as e:
    logger.warning("Could not determine .env path: %s", e)
    _ENV_FILE_PATH = None  # Use env vars only (set via docker-compose)


# ═════════════════════════════════════════════
# 🟡 P3-5: 环境枚举
# ═════════════════════════════════════════════


class Environment(str, Enum):
    """运行环境枚举"""
    DEVELOPMENT = "development"
    STAGING = "staging"
    PRODUCTION = "production"
    TEST = "test"

    @property
    def is_production(self) -> bool:
        return self == Environment.PRODUCTION

    @property
    def is_development(self) -> bool:
        return self == Environment.DEVELOPMENT

    @property
    def is_test(self) -> bool:
        return self == Environment.TEST


# ═════════════════════════════════════════════
# 🟡 P3-5: 子配置模型
# ═════════════════════════════════════════════


class DatabaseConfig(BaseModel):
    """
    PostgreSQL 数据库配置

    安全注意事项:
    - 密码等敏感凭证必须通过环境变量注入，禁止硬编码
    - 生产环境必须使用 SSL/TLS 加密连接（ssl_mode 参数）
    - 遵循最小权限原则：数据库用户仅授予必要的 DML 权限
    - 支持凭证轮换：修改环境变量后调用 reload_settings() 即可生效

    性能优化建议:
    - pool_size 建议设为 (CPU核心数 * 2) + 有效磁盘数
    - max_overflow 建议设为 pool_size 的 50%
    - pool_recycle 应小于数据库的 wait_timeout（默认 8h）
    - 生产环境建议启用 pool_pre_ping（在 session.py 中已默认开启）

    故障排除:
    - 连接超时: 检查 DATABASE_URL、防火墙、PostgreSQL pg_hba.conf
    - 认证失败: 确认用户名/密码正确，检查 pg_hba.conf 认证方式
    - SSL 错误: 确认 ssl_mode 与服务器证书配置匹配
    - 连接池耗尽: 增大 pool_size / max_overflow，排查长事务或慢查询
    """

    url: str = Field(alias="DATABASE_URL",
        default="",
        description=(
            "PostgreSQL 连接 URL，格式: postgresql+asyncpg://user:password@host:port/dbname "
            "| 必须通过环境变量 DATABASE_URL 或 POSTGRES_* 组合注入"
        ),
    )
    pool_size: int = Field(
        default=20, ge=1, le=100,
        description="连接池常驻连接数（建议: CPU核心数*2）",
    )
    max_overflow: int = Field(
        default=10, ge=0, le=50,
        description="连接池溢出上限（超出 pool_size 的临时连接数）",
    )
    pool_timeout: int = Field(
        default=30, ge=1,
        description="获取连接超时时间（秒），超时抛出 TimeoutError",
    )
    pool_recycle: int = Field(
        default=3600, ge=300,
        description="连接回收周期（秒），防止使用过期连接",
    )
    echo: bool = Field(default=False, description="是否打印 SQL 语句（仅开发调试用）")
    echo_pool: bool = Field(default=False, description="是否打印连接池状态日志")
    ssl_mode: str = Field(
        default="prefer",
        description=(
            "SSL 模式: disable | prefer | require | verify-ca | verify-full "
            "| 生产环境建议 require 或 verify-full"
        ),
    )
    statement_timeout_ms: int = Field(
        default=30000, ge=1000,
        description="单条 SQL 语句超时（毫秒），防止慢查询阻塞连接池",
    )

    @field_validator("url", mode="before")
    @classmethod
    def validate_and_build_url(cls, v: str, info) -> str:
        """
        验证并构建 PostgreSQL 连接 URL

        优先级:
        1. DATABASE_URL 环境变量（最高优先级）
        2. POSTGRES_* 组合环境变量构建
        3. 直接传入的 url 值（仅当环境变量未设置时使用）

        安全: 拒绝任何非 PostgreSQL 的连接 URL（如 sqlite、mysql）
        """
        # 首先检查环境变量（最高优先级）- ALWAYS check env vars first!
        db_url = os.environ.get("DATABASE_URL")
        if db_url:
            if db_url.startswith("sqlite"):
                raise ValueError(
                    "SQLite 连接已被禁用。DATABASE_URL 不能使用 sqlite:// 协议。"
                    "请设置 DATABASE_URL=postgresql+asyncpg://user:password@host:port/dbname"
                )
            if not db_url.startswith(("postgresql", "postgres")):
                raise ValueError(
                    f"不支持的数据库类型: {db_url.split('://')[0] if '://' in db_url else db_url}。"
                    "本项目仅支持 PostgreSQL。"
                )
            return db_url

        # 其次检查 POSTGRES_* 组合环境变量
        host = os.environ.get("POSTGRES_HOST")
        port = os.environ.get("POSTGRES_PORT", "5432")
        user = os.environ.get("POSTGRES_USER")
        password = os.environ.get("POSTGRES_PASSWORD")
        db = os.environ.get("POSTGRES_DB")

        if host and user and password and db:
            return f"postgresql+asyncpg://{user}:{password}@{host}:{port}/{db}"

        # 最后使用直接传入的值（如果提供了有效的值）
        if v and v != "" and v != "None":
            if v.startswith("sqlite"):
                raise ValueError(
                    "SQLite 连接已被禁用。本项目仅支持 PostgreSQL。"
                    "请设置 DATABASE_URL=postgresql+asyncpg://user:password@host:port/dbname"
                )
            if not v.startswith(("postgresql", "postgres")):
                raise ValueError(
                    f"不支持的数据库类型: {v.split('://')[0] if '://' in v else v}。"
                    "本项目仅支持 PostgreSQL。"
                )
            return v

        raise ValueError(
            "未找到有效的 PostgreSQL 数据库连接配置。\n"
            "请设置以下任一方式:\n"
            "  方式1 (推荐): 设置环境变量 DATABASE_URL=postgresql+asyncpg://user:password@host:port/dbname\n"
            "  方式2: 设置 POSTGRES_HOST, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB 环境变量"
        )

    @field_validator("ssl_mode", mode="after")
    @classmethod
    def validate_ssl_mode(cls, v: str) -> str:
        """验证 SSL 模式值"""
        valid_modes = {"disable", "prefer", "require", "verify-ca", "verify-full"}
        if v not in valid_modes:
            raise ValueError(f"无效的 ssl_mode: {v}，可选值: {valid_modes}")
        return v


class RedisConfig(BaseModel):
    """Redis 配置"""
    url: str = Field(default="redis://localhost:6379/0", description="Redis 连接 URL")
    max_connections: int = Field(default=50, ge=1, description="最大连接数")
    socket_timeout: int = Field(default=5, ge=1, description="Socket 超时（秒）")
    socket_connect_timeout: int = Field(default=5, ge=1, description="Socket 连接超时（秒）")
    decode_responses: bool = Field(default=True, description="是否自动解码响应")
    ssl: bool = Field(default=False, description="是否启用 SSL")
    cache_ttl: int = Field(default=3600, ge=0, description="默认缓存 TTL（秒）")


class CeleryConfig(BaseModel):
    """Celery 异步任务配置"""
    broker_url: str = Field(alias="DATABASE_URL",
        default="redis://localhost:6379/1",
        description="Celery Broker URL (Redis)，需以 redis:// 或 rediss:// 开头"
    )
    result_backend: str = Field(
        default="redis://localhost:6379/1",
        description="Celery Result Backend，与 broker 可相同或不同"
    )
    task_default_queue: str = Field(
        default="import_queue",
        description="默认任务队列名"
    )
    task_serializer: str = Field(
        default="json",
        description="任务数据序列化格式（仅支持 json）"
    )
    accept_content: List[str] = Field(
        default_factory=lambda: ["json"],
        description="接受的序列化格式列表"
    )
    task_track_started: bool = Field(
        default=True,
        description="跟踪任务开始状态"
    )
    task_time_limit: int = Field(
        default=3600,
        description="单任务最大运行时间（秒），大文件导入建议调高"
    )
    task_soft_time_limit: int = Field(
        default=3000,
        description="软时间提前警告时间（秒），应小于 task_time_limit"
    )
    result_expires: int = Field(
        default=3600,
        description="任务结果过期时间（秒）"
    )

    @field_validator("broker_url", "result_backend")
    def validate_redis_url(cls, v: str) -> str:  # noqa: N805 - Pydantic validator (classmethod)
        """验证 Redis URL 必须以 redis:// 或 rediss:// 开头"""
        if not (v.startswith("redis://") or v.startswith("rediss://")):
            raise ValueError("URL 必须以 redis:// 或 rediss:// 开头")
        return v


class SecurityConfig(BaseSettings):
    """安全配置"""
    model_config = SettingsConfigDict(
        env_file=None, extra="ignore", case_sensitive=False
    )
    secret_key: str = Field(default="", description="JWT 签名密钥")
    jwt_algorithm: str = Field(default="HS256", description="JWT 算法")
    jwt_expire_minutes: int = Field(default=60, ge=1, description="JWT 过期时间（分钟）")
    jwt_refresh_expire_days: int = Field(default=30, ge=1, description="刷新令牌过期时间（天）")
    jwt_issuer: str = Field(default="rmfood", description="JWT 签发者")
    jwt_audience: str = Field(default="rmfood-api", description="JWT 受众")
    password_min_length: int = Field(default=8, ge=4, description="密码最小长度")
    password_require_uppercase: bool = Field(default=True, description="密码是否需要大写字母")
    password_require_number: bool = Field(default=True, description="密码是否需要数字")
    cors_origins: List[str] = Field(default_factory=list, description="CORS 允许的源")
    cors_allow_credentials: bool = Field(default=True, description="是否允许携带凭证")
    csrf_secret: str = Field(default="", description="CSRF double-submit secret")
    cookie_secure: bool | None = Field(default=None, description="Cookie Secure 属性覆盖: None=跟随debug(生产True)；false=纯HTTP部署允许非HTTPS cookie；true=强制HTTPS")
    # ─── 登录安全策略（供 oauth2_auth.py 的 AccountLockout / 限流使用） ───
    # 默认值对齐 app/core/security/account_lockout.py:AccountLockout.__init__ 的 5 / 15 分钟
    max_login_attempts: int = Field(default=5, ge=1, description="允许的最大连续登录失败次数，达到后临时锁定账号")
    lockout_duration_minutes: int = Field(default=15, ge=1, description="账号锁定持续时间（分钟）")
    max_login_attempts_per_ip: int = Field(default=10, ge=1, description="单 IP 每分钟最大登录请求数（IP 限流）")

    @field_validator("secret_key", mode="before")
    @classmethod
    def ensure_secret_key(cls, v: str) -> str:
        import os

        if not v:
            env = os.environ.get("ENV", "development")
            # 生产环境禁止使用随机 SECRET_KEY
            if env not in ("development", "test"):
                raise ValueError(
                    "生产环境中必须设置 SECRET_KEY 环境变量。"
                    "请通过环境变量 SECRET_KEY 设置强密钥（至少 32 字符）"
                )
            import logging
            logging.getLogger(__name__).warning(
                "⚠️ SECRET_KEY 未设置（开发环境），仅用于调试，"
                "在生产环境中此行为会被阻止"
            )
            return secrets.token_urlsafe(32)

        if len(v) < 32:
            raise ValueError("SECRET_KEY 长度必须 >= 32 字符")
        return v

    @model_validator(mode="after")
    def ensure_secret_key_valid(self) -> "SecurityConfig":
        """确保 secret_key 有效（在模型验证后补充默认值并校验长度）"""
        import os
        if not self.secret_key:
            env = os.environ.get("ENV", "development")
            if env not in ("development", "test"):
                raise ValueError(
                    "生产环境中必须设置 SECRET_KEY 环境变量。"
                    "请通过环境变量 SECRET_KEY 设置强密钥（至少 32 字符）"
                )
            import logging
            logging.getLogger(__name__).warning(
                "⚠️ SECRET_KEY 未设置（开发环境），仅用于调试，"
                "在生产环境中此行为会被阻止"
            )
            self.secret_key = secrets.token_urlsafe(32)
        elif len(self.secret_key) < 32:
            raise ValueError("SECRET_KEY 长度必须 >= 32 字符")
        return self


class LoggingConfig(BaseModel):
    """日志配置"""
    level: str = Field(default="INFO", description="日志级别")
    format: str = Field(default="json", description="日志格式: json / text")
    enable_console: bool = Field(default=True, description="是否输出到控制台")
    enable_file: bool = Field(default=True, description="是否输出到文件")
    file_dir: str = Field(default="logs", description="日志文件目录")
    file_max_bytes: int = Field(default=50 * 1024 * 1024, description="单文件最大大小（字节）")
    file_backup_count: int = Field(default=10, ge=0, description="保留的备份文件数")
    slow_query_threshold_ms: int = Field(default=1000, ge=0, description="慢查询阈值（毫秒）")
    slow_request_threshold_ms: int = Field(default=2000, ge=0, description="慢请求阈值（毫秒）")


class AIServiceConfig(BaseModel):
    """AI 服务配置"""
    api_key: str = Field(default="", description="AI 服务 API Key")
    base_url: str = Field(alias="DATABASE_URL", default="", description="AI 服务 Base URL")
    model: str = Field(default="gpt-4", description="默认模型")
    max_tokens: int = Field(default=16000, ge=1, le=100000, description="最大 Token 数")
    temperature: float = Field(default=0.7, ge=0.0, le=2.0, description="Temperature 参数")
    request_timeout: int = Field(default=120, ge=1, description="LLM 读超时（秒）：两次数据读取之间的最大间隔")
    max_retries: int = Field(default=3, ge=0, description="最大重试次数")
    retry_delay: float = Field(default=1.0, ge=0, description="重试延迟（秒）")


class ServerConfig(BaseModel):
    """服务器配置"""
    host: str = Field(default="0.0.0.0", description="监听地址")
    port: int = Field(default=8000, ge=1, le=65535, description="监听端口")
    workers: int = Field(default=4, ge=1, description="工作进程数")
    reload: bool = Field(default=False, description="是否启用热重载（仅开发环境）")
    timeout_keep_alive: int = Field(default=30, ge=1, description="Keep-alive 超时（秒）")
    limit_concurrency: int = Field(default=1000, ge=1, description="最大并发连接数")
    limit_max_requests: int = Field(default=10000, ge=0, description="单个 worker 最大处理请求数")


class MonitoringConfig(BaseModel):
    """监控配置"""
    enable_metrics: bool = Field(default=True, description="是否启用 Prometheus 指标")
    metrics_port: int = Field(default=9090, ge=1, description="Prometheus 端口")
    health_check_interval: int = Field(default=30, ge=1, description="健康检查间隔（秒）")
    # ─── OTel SDK 切换开关 ──────────────────────────────────
    use_otel_sdk: bool = Field(
        default=False,
        alias="USE_OTEL_SDK",
        description="是否启用官方 opentelemetry-sdk 替代自研实现（生产环境推荐开启）"
    )
    otel_exporter_endpoint: str = Field(
        default="",
        alias="OTEL_EXPORTER_ENDPOINT",
        description="OTel 导出器端点（如 http://tempo:4318）"
    )


# ═════════════════════════════════════════════
# 🟡 P3-5: 主配置类
# ═════════════════════════════════════════════


class Settings(BaseSettings):
    """
    📦 应用主配置

    从以下来源按优先级加载配置:
    1. 环境变量（最高优先级）
    2. .env 文件
    3. 开发默认值（最低优先级）

    使用示例:
        settings = Settings()  # 自动加载
        # print(settings.app.env)  # development
        # print(settings.database.url)  # postgresql://...
    """

    # ─── 环境配置 ───
    app_env: Environment = Field(default=Environment.DEVELOPMENT, alias="ENV")
    debug: bool = Field(default=False, alias="DEBUG")

    # ─── 运行时版本覆盖（ADR-038） ───
    # 允许部署环境通过 APP_VERSION 覆盖镜像内嵌的版本号（例如打补丁构建）。
    # 优先级：APP_VERSION 环境变量 > app.version.PLATFORM_VERSION。
    # 命名为 app_version_override 以避免与下方 app_version 属性重名。
    app_version_override: Optional[str] = Field(
        default=None,
        alias="APP_VERSION",
        description="覆盖平台发布版本（部署期打补丁用；留空则使用 app.version.__version__）",
    )

    # ─── Cookie Secure 覆盖 ───
    # 顶层字段，可从 .env 的 COOKIE_SECURE 读取（dotenv 源仅作用于顶层 Settings）。
    # 初始化后同步到 security.cookie_secure，供 create_secure_cookie_settings 使用。
    cookie_secure: Optional[bool] = Field(default=None, alias="COOKIE_SECURE")

    # ─── LLM 出站代理（可选） ───
    # 有的网络只有经本地代理才能访问模型服务商（例如 Clash 的 127.0.0.1:7897），
    # 直连会 ConnectError。这里显式配置而不是全局 trust_env：避免把内网调用一起改道。
    llm_http_proxy: Optional[str] = Field(
        default=None,
        alias="LLM_HTTP_PROXY",
        description="访问 LLM 服务商使用的 HTTP(S) 代理，如 http://127.0.0.1:7897；留空则直连",
    )

    # ─── 初始管理员账号 ───
    admin_username: str = Field(default="admin", alias="ADMIN_USERNAME", description="初始管理员用户名")
    admin_password: str = Field(default="", alias="ADMIN_PASSWORD", description="初始管理员密码（生产环境必须通过环境变量设置）")
    admin_email: str = Field(default="admin@rmfood.com", alias="ADMIN_EMAIL", description="初始管理员邮箱")

    # ─── dev 端到端冒烟固定密码（仅非 PRODUCTION 生效）───
    # 用途：自动化登录冒烟需要一个「用户名/密码固定已知」的账号。
    # 设 DEV_TEST_PASSWORD 环境变量后，init_db 会在【非 PRODUCTION】环境启动时，
    # 把 settings.admin_username（默认 admin）账号的密码 upsert 成该固定值
    # （账号不存在则创建，已存在则同步密码——解决「仅改 config 不更新已有密码」问题）。
    # 默认留空 → 行为完全不变（沿用 admin_password 的随机/环境变量逻辑）。
    # 安全：PRODUCTION 下若设置此变量，启动直接报错拒绝（见 _validate_config），
    #       绝不会在生产出现固定弱密码。
    dev_test_password: str = Field(
        default="",
        alias="DEV_TEST_PASSWORD",
        description="dev/测试端到端冒烟固定密码（仅非生产生效；留空则不启用，行为不变）",
    )

    # ─── 平台默认组织启动自愈引导（ORG-001 方案 C）───
    # 默认开启：启动时若 organizations 表为空，自愈确保平台默认组织（slug=rmfood-platform）
    # 存在并回填存量用户归属，防止默认组织被误删后 /api/v1/formulas 等租户隔离端点 403。
    # 关闭（ORG_AUTO_BOOTSTRAP=false）则完全禁用，不产生任何写库副作用。
    org_auto_bootstrap: bool = Field(
        default=True,
        alias="ORG_AUTO_BOOTSTRAP",
        description="启动时自愈确保平台默认组织存在（防止组织被误删后租户隔离端点 403）",
    )

    # ─── 子配置 ───
    app: "AppInfoConfig" = Field(default_factory=lambda: AppInfoConfig())
    database: DatabaseConfig = Field(default_factory=DatabaseConfig)
    redis: RedisConfig = Field(default_factory=RedisConfig)
    security: SecurityConfig = Field(default_factory=SecurityConfig)
    logging: LoggingConfig = Field(default_factory=LoggingConfig)
    ai_service: AIServiceConfig = Field(default_factory=AIServiceConfig)
    encryption: "EncryptionConfig" = Field(default_factory=lambda: EncryptionConfig())  # type: ignore[valid-type]
    server: ServerConfig = Field(default_factory=ServerConfig)
    monitoring: MonitoringConfig = Field(default_factory=MonitoringConfig)

    celery: CeleryConfig = Field(default_factory=CeleryConfig)

    model_config = SettingsConfigDict(
        # Use the robustly calculated .env file path
        env_file=_ENV_FILE_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    def __init__(self, **data):
        # Pydantic-settings v2 已自动处理 .env 文件加载 (通过 model_config env_file 配置)
        # 不再需要手动调用 load_dotenv，避免工作目录相关问题
        super().__init__(**data)
        self._fix_nested_config()
        self._apply_env_overrides()  # Apply env overrides BEFORE validation
        self._validate_config()      # Now validate after all overrides are applied

    def _fix_nested_config(self) -> None:
        """
        修复嵌套配置（pydantic-settings v2 的嵌套模型更新问题）

        支持 DATABASE__URL（pydantic-settings v2 嵌套格式）和 DATABASE_URL（扁平格式）。
        同时拒绝任何 SQLite URL。
        """
        import os
        # SECRET_KEY：.env 的 SECRET_KEY 无顶层字段，被 pydantic(extra=ignore) 忽略，
        # 仅 OS 环境变量生效。若 OS 未设置 SECRET_KEY，回退读取 .env 文件，保证重启后
        # JWT 密钥稳定（否则 dev 下随机生成，重启后旧 token 失效导致全员退出登录）。
        # 优先级：OS 环境变量(在 _apply_env_overrides 中覆盖) > .env 文件。
        if not os.environ.get("SECRET_KEY"):
            env_path = _ENV_FILE_PATH
            if env_path and os.path.exists(env_path):
                try:
                    with open(env_path, "r", encoding="utf-8") as _env_f:
                        for _env_line in _env_f:
                            _env_line = _env_line.strip()
                            if _env_line.startswith("SECRET_KEY="):
                                _secret_val = _env_line.split("=", 1)[1].strip().strip('"').strip("'")
                                if _secret_val and len(_secret_val) >= 32:
                                    self.security.secret_key = _secret_val
                                break
                except Exception:
                    pass
        # 数据库 URL：支持多种环境变量格式
        db_url = os.environ.get("DATABASE__URL") or os.environ.get("DATABASE_URL")
        if db_url:
            if db_url.startswith("sqlite"):
                raise ValueError(
                    "SQLite 连接已被禁用。检测到 DATABASE_URL 使用了 sqlite:// 协议。"
                    "请改为: DATABASE_URL=postgresql+asyncpg://user:password@host:port/dbname"
                )
            self.database.url = db_url
        if os.environ.get("DATABASE__POOL_SIZE"):
            self.database.pool_size = int(os.environ["DATABASE__POOL_SIZE"])
        if os.environ.get("DATABASE__MAX_OVERFLOW"):
            self.database.max_overflow = int(os.environ["DATABASE__MAX_OVERFLOW"])
        if os.environ.get("DATABASE__SSL_MODE"):
            self.database.ssl_mode = os.environ["DATABASE__SSL_MODE"]

        # Celery 相关环境变量覆盖
        if os.environ.get("CELERY__BROKER_URL"):
            self.celery.broker_url = os.environ["CELERY__BROKER_URL"]
        if os.environ.get("CELERY__RESULT_BACKEND"):
            self.celery.result_backend = os.environ["CELERY__RESULT_BACKEND"]

        # Redis URL：支持 REDIS_URL（扁平）和 REDIS__URL（嵌套）两种格式
        redis_url = os.environ.get("REDIS__URL") or os.environ.get("REDIS_URL")
        if redis_url:
            self.redis.url = redis_url

        if os.environ.get("SECURITY__SECRET_KEY"):
            self.security.secret_key = os.environ["SECURITY__SECRET_KEY"]
        if os.environ.get("SECURITY__CORS_ORIGINS"):
            import json
            try:
                self.security.cors_origins = json.loads(os.environ["SECURITY__CORS_ORIGINS"])
            except json.JSONDecodeError:
                pass

        # Cookie Secure 覆盖：纯 HTTP 部署（局域网 IP / 公网 IP 无 TLS）必须设为 false，
        # 否则浏览器丢弃带 Secure 属性的 Set-Cookie，登录后无法维持会话。
        # 优先级: 进程环境 SECURITY__COOKIE_SECURE > .env 顶层 COOKIE_SECURE（self.cookie_secure）
        env_cookie_secure = os.environ.get("SECURITY__COOKIE_SECURE")
        if env_cookie_secure is not None:
            self.security.cookie_secure = env_cookie_secure.lower() in ("1", "true", "yes")
        elif self.cookie_secure is not None:
            self.security.cookie_secure = self.cookie_secure

    def _validate_config(self) -> None:
        """
        配置校验

        检查项:
        - 生产环境必须设置 SECRET_KEY
        - 生产环境日志级别不能为 DEBUG
        - 数据库 URL 必须是 PostgreSQL 协议
        - 生产环境 SSL 模式不能为 disable
        """
        errors = []

        # ===== 新增：生产环境 SECRET_KEY 强制性检查 =====
        if self.app_env == Environment.PRODUCTION:
            if not self.security.secret_key:
                raise ValueError("生产环境中 SECRET_KEY 是必需的（通过环境变量 SECRET_KEY 设置）")

        # 数据库 URL 协议检查
        if self.database.url:
            if self.database.url.startswith("sqlite"):
                errors.append(
                    "SQLite 连接已被禁用。请设置 DATABASE_URL 为 PostgreSQL 连接串。"
                )
            elif not self.database.url.startswith(("postgresql", "postgres")):
                errors.append(
                    f"数据库 URL 协议不支持: {self.database.url.split('://')[0]}，"
                    "仅支持 postgresql+asyncpg://"
                )

        # 生产环境检查
        if self.app_env == Environment.PRODUCTION:
            if self.logging.level == "DEBUG":
                errors.append("生产环境日志级别不能为 DEBUG")

            if self.database.ssl_mode == "disable":
                errors.append(
                    "生产环境数据库 SSL 模式不能为 disable，"
                    "建议使用 require 或 verify-full"
                )

            if self.admin_password in ("admin123", "change-this-password-in-production"):
                errors.append(
                    "生产环境管理员密码不能使用默认值，"
                    "请设置 ADMIN_PASSWORD 环境变量为强密码"
                )

            # 硬安全约束：PRODUCTION 严禁启用 dev 固定冒烟密码，避免生产出现固定弱密码。
            if self.dev_test_password:
                errors.append(
                    "生产环境禁止设置 DEV_TEST_PASSWORD（dev 端到端冒烟固定密码），"
                    "请在 PRODUCTION 移除该环境变量"
                )

        # 开发/测试环境：如果 admin_password 为空，生成随机密码
        if self.app_env != Environment.PRODUCTION and not self.admin_password:
            logger.warning(
                "Admin password is empty in development/test environment. Using randomly generated password."
            )
            import secrets
            self.admin_password = secrets.token_urlsafe(16)

        if errors:
            error_msg = "\n".join(f"  - {e}" for e in errors)
            raise ValueError(f"配置校验失败:\n{error_msg}")

    def _apply_env_overrides(self) -> None:
        """应用环境变量覆盖，使用安全的 URL 解析方法."""
        from urllib.parse import urlparse, urlunparse

        for env_key, value in os.environ.items():
            if env_key.startswith("APP_"):
                continue

            # POSTGRES_HOST - 安全替换主机名
            if env_key == "POSTGRES_HOST" and self.database.url:
                parsed = urlparse(self.database.url)
                if parsed.hostname:
                    self.database.url = urlunparse(
                        (parsed.scheme, parsed.username, value, parsed.port, parsed.path, parsed.query)
                    )

            # POSTGRES_PORT - 安全替换端口
            elif env_key == "POSTGRES_PORT" and self.database.url:
                parsed = urlparse(self.database.url)
                port_int = int(value) if value.isdigit() else parsed.port or 5432
                self.database.url = urlunparse(
                    (parsed.scheme, parsed.username, parsed.hostname, port_int, parsed.path, parsed.query)
                )

            # REDIS_HOST - 安全替换 Redis 主机名
            elif env_key == "REDIS_HOST" and self.redis.url:
                parsed = urlparse(self.redis.url)
                self.redis.url = urlunparse((parsed.scheme, value, parsed.hostname, parsed.port, parsed.path, parsed.query))

            # SECRET_KEY - 直接赋值（校验长度）
            elif env_key == "SECRET_KEY" and value:
                if len(value) < 32:
                    raise ValueError(f"SECRET_KEY 长度必须 >= 32 字符，当前: {len(value)}")
                self.security.secret_key = value

            # LOG_LEVEL - 直接赋值
            elif env_key == "LOG_LEVEL":
                self.logging.level = value.upper()

    @computed_field
    @property
    def is_production(self) -> bool:
        """是否是生产环境"""
        return self.app_env == Environment.PRODUCTION

    @computed_field
    @property
    def is_development(self) -> bool:
        """是否是开发环境"""
        return self.app_env == Environment.DEVELOPMENT

    @computed_field
    @property
    def is_test(self) -> bool:
        """是否是测试环境"""
        return self.app_env == Environment.TEST

    # ── 向后兼容属性（扁平化访问） ──
    @property
    def app_name(self) -> str:
        return self.app.name

    @property
    def app_version(self) -> str:
        """平台发布版本（ADR-038）。

        优先级：APP_VERSION 环境变量 > app.version.PLATFORM_VERSION。
        注意这是「平台发布版本」，与 REST API 契约版本
        （api_version.CURRENT_API_VERSION）是两个独立轴。
        """
        return self.app_version_override or self.app.version

    @property
    def cors_origins(self) -> List[str]:
        return self.get_cors_origins()

    @property
    def redis_url(self) -> str:
        return self.redis.url

    @property
    def redis_available(self) -> bool:
        """检测 Redis 是否可用（fail-fast + 30s 结果缓存）。

        ⚠ 本属性在异步请求路径中同步求值，绝不允许长时间阻塞：
        - socket_connect_timeout/socket_timeout=0.2s，避免 TCP connect 使用系统默认超时；
        - 结果缓存 30s（含不可用），避免每个请求都去 ping 一个挂掉的 Redis。
        """
        global _redis_avail_cache
        if not self.redis_url:
            return False
        now = time.monotonic()
        if (
            _redis_avail_cache is not None
            and (now - _redis_avail_cache[0]) < _REDIS_AVAIL_CACHE_TTL_SECONDS
        ):
            return _redis_avail_cache[1]
        client = None
        try:
            import redis
            client = redis.from_url(
                self.redis_url,
                decode_responses=True,
                db=1,
                socket_connect_timeout=0.2,
                socket_timeout=0.2,
                socket_keepalive=False,
            )
            client.ping()
            available = True
        except Exception as e:
            logger.debug("Redis 连接验证失败: %s", e)
            available = False
        finally:
            if client is not None:
                try:
                    client.close()
                except Exception:
                    pass
        _redis_avail_cache = (now, available)
        return available

    @property
    def database_url(self) -> str:
        return self.database.url

    @property
    def database_host(self) -> str:
        """从连接 URL 中解析主机地址"""
        try:
            url = self.database.url
            if "@" in url:
                host_part = url.split("@")[1].split("/")[0]
                return host_part.split(":")[0]
        except (IndexError, ValueError):
            pass
        return "localhost"

    @property
    def database_port(self) -> int:
        """从连接 URL 中解析端口号"""
        try:
            url = self.database.url
            if "@" in url:
                host_part = url.split("@")[1].split("/")[0]
                if ":" in host_part:
                    return int(host_part.split(":")[1])
        except (IndexError, ValueError):
            pass
        return 5432

    @property
    def database_name(self) -> str:
        """从连接 URL 中解析数据库名"""
        try:
            url = self.database.url
            if "/" in url:
                return url.split("/")[-1].split("?")[0]
        except (IndexError, ValueError):
            pass
        return "rmfood_db"

    @property
    def database_read_replica_url(self) -> Optional[str]:
        return None

    @property
    def elasticsearch_url(self) -> Optional[str]:
        return None

    @property
    def elasticsearch_available(self) -> bool:
        return False

    @property
    def elasticsearch_api_key(self) -> str:
        return ""

    @property
    def secret_key(self) -> str:
        return self.security.secret_key

    def get_cors_origins(self) -> List[str]:
        """获取 CORS 源列表"""
        origins = self.security.cors_origins or []

        # 开发环境允许 localhost + 局域网 IP 访问
        if self.app_env == Environment.DEVELOPMENT:
            origins.extend([
                "http://localhost:3000",
                "http://127.0.0.1:3000",
                "http://localhost:8000",
                "*",  # 开发环境允许任意来源（局域网/IP 访问）
            ])

        return list(set(origins))

    def to_dict(self, include_sensitive: bool = False) -> Dict[str, Any]:
        """
        导出配置为字典

        Args:
            include_sensitive: 是否包含敏感字段
        """
        result = {}

        for field_name in ["app_env", "debug", "database", "redis", "security",
                           "logging", "ai_service", "server", "monitoring"]:
            field_value = getattr(self, field_name)
            if hasattr(field_value, "model_dump"):
                data = field_value.model_dump()

                # 脱敏敏感字段
                if not include_sensitive and field_name == "security":
                    sensitive_keys = ["secret_key", "password"]
                    for key in sensitive_keys:
                        if key in data:
                            data[key] = "***REDACTED***"

                result[field_name] = data
            else:
                result[field_name] = field_value

        return result


class EncryptionConfig(BaseSettings):
    """加密配置"""
    model_config = SettingsConfigDict(
        env_file=None, extra="ignore", case_sensitive=False
    )
    encryption_key: Optional[str] = Field(default=None, alias="ENCRYPTION_KEY", description="API Key 加密密钥（生产环境必须设置，不使用 SECRET_KEY）")


class AppInfoConfig(BaseModel):
    """应用信息配置"""
    name: str = "RMFOOD配方平台"
    # 单一事实源：app.version.PLATFORM_VERSION（ADR-038）。
    # 修改版本号请运行 `npm run version:bump`，不要手工编辑。
    version: str = platform_version
    description: str = "AI 驱动的配方管理系统"
    api_prefix: str = "/api/v1"
    docs_url: str = "/docs"
    redoc_url: str = "/redoc"


# ═════════════════════════════════════════════
# 🟡 P3-5: 配置单例
# ═════════════════════════════════════════════


# 全局配置单例
_settings: Optional[Settings] = None


def get_settings() -> Settings:
    """获取配置单例（延迟加载）"""
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings


def reload_settings() -> Settings:
    """重新加载配置（热重载）"""
    global _settings
    _settings = Settings()
    logger.info("配置已重新加载")
    return _settings


# 注意：不再自动创建全局 settings 实例
# 请显式调用 get_settings() 获取配置单例：
#   from app.core.config import get_settings
#   settings = get_settings()
#
# 这种延迟初始化方式避免在模块导入时抛出异常，
# 使测试和其他模块可以更灵活地处理配置错误。


# ═════════════════════════════════════════════
# 🟡 P3-5: 配置文档生成
# ═════════════════════════════════════════════


def generate_config_docs() -> str:
    """生成配置文档（Markdown 格式）"""
    docs = [
        "# 配置参数说明",
        "",
        "## 环境变量",
        "",
        "| 变量名 | 类型 | 默认值 | 说明 |",
        "|--------|------|--------|------|",
    ]

    env_vars = [
        ("ENV", "string", "development", "运行环境: development / staging / production / test"),
        ("DEBUG", "boolean", "false", "是否启用调试模式"),
        ("SECRET_KEY", "string", "-", "JWT 签名密钥（生产环境必须设置）"),
        ("DATABASE_URL", "string", "-", "数据库连接 URL"),
        ("REDIS_URL", "string", "redis://localhost:6379/0", "Redis 连接 URL"),
        ("LOG_LEVEL", "string", "INFO", "日志级别"),
        ("CORS_ORIGINS", "string", "-", "CORS 允许的源（逗号分隔）"),
        ("AI_API_KEY", "string", "-", "AI 服务 API Key"),
        ("AI_BASE_URL", "string", "-", "AI 服务 Base URL"),
    ]

    for var, var_type, default, description in env_vars:
        docs.append(f"| `{var}` | {var_type} | `{default}` | {description} |")

    docs.extend([
        "",
        "## 配置优先级",
        "",
        "1. 环境变量（最高）",
        "2. `.env` 文件",
        "3. 代码默认值（最低）",
        "",
        "## 示例 .env 文件",
        "",
        "```bash",
        "ENV=production",
        "DEBUG=false",
        "SECRET_KEY=your-very-long-secret-key-here-minimum-32-characters",
        "DATABASE_URL=postgresql+asyncpg://user:pass@host:5432/db",
        "REDIS_URL=redis://localhost:6379/0",
        "LOG_LEVEL=INFO",
        "CORS_ORIGINS=https://example.com,https://app.example.com",
        "AI_API_KEY=sk-...",
        "AI_BASE_URL=https://api.openai.com/v1",
        "```",
    ])

    return "\n".join(docs)


# ═════════════════════════════════════════════
# 🟡 P3-5: 模块导出
# ═════════════════════════════════════════════


__all__ = [
    # 配置类
    "Settings",
    "DatabaseConfig",
    "RedisConfig",
    "SecurityConfig",
    "LoggingConfig",
    "AIServiceConfig",
    "ServerConfig",
    "MonitoringConfig",
    "AppInfoConfig",
    # 枚举
    "Environment",
    # 函数
    "get_settings",
    "reload_settings",
    "generate_config_docs",
    # 实例
    "settings",
]


# ═════════════════════════════════════════════
# 🟡 P3-5: 全局懒代理设置对象（向后兼容）
# ═════════════════════════════════════════════


class _LazySettings:
    """懒代理 settings，首次访问属性时才初始化 Settings 实例。

    这个对象提供与直接导入 settings 完全相同的接口，但延迟创建
    actual Settings 实例，直到第一次属性访问发生。这避免了模块
   导入时的潜在异常，并保持了向后兼容性。
    """

    def __getattr__(self, name):
        # 直接调用同一模块中的 get_settings()，避免循环导入问题
        return getattr(get_settings(), name)

    def __repr__(self):
        try:
            # 直接调用同一模块中的 get_settings()，避免循环导入问题
            return repr(get_settings())
        except Exception as e:
            logger.debug("Settings 序列化失败（非致命）: %s", e)
            return "<LazySettings (Settings not yet initialized)>"


# 创建懒代理实例，供 backward-compatible 导入使用
settings = _LazySettings()


# ═════════════════════════════════════════════
# 🟡 自助注册开关（默认关闭）
# ═════════════════════════════════════════════


def self_registration_enabled() -> bool:
    """自助注册开关。**默认 OFF**。

    背景：``POST /api/v1/auth/register`` 是为「将来开放自助注册」保留的端点
    （产品决定保留代码，不删除）。但该端点无任何鉴权，一旦可达即可创建
    ``role=RESEARCHER, is_active=True`` 的可用账号，等于绕过白名单准入审核。
    因此默认关闭，仅在明确配置 ``AUTH_SELF_REGISTRATION=on`` 时开放。

    取值：``on`` / ``1`` / ``true`` / ``yes``（大小写不敏感）为开启，其余一律关闭。
    生效方式：**下次服务启动**（本函数随进程读取 env）。

    注意：后端测试依赖该端点注册用户，``backend/tests/conftest.py`` 已统一
    置为 ``on``，故测试行为不变。
    """
    return os.environ.get("AUTH_SELF_REGISTRATION", "off").strip().lower() in (
        "on",
        "1",
        "true",
        "yes",
    )
