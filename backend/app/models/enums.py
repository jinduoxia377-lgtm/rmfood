"""RMFOOD 枚举定义模块"""

import enum


class UserRole(str, enum.Enum):
    GUEST = "guest"
    RESEARCHER = "researcher"
    FORMULATOR = "formulator"
    REVIEWER = "reviewer"
    ADMIN = "admin"
    # 莱茵新闻编辑角色（03-backend.md §4.2 方案 A）：
    # users.role 列是 VARCHAR(20)、存大写枚举名、无 CHECK 约束 → 新增成员**零 DB 迁移**。
    # 语义：EDITOR 写稿/提交审核，REVIEWER 审核+下线，ADMIN 兜底直发（00-方案总览 Q3）。
    EDITOR = "editor"


class FormulaStatus(str, enum.Enum):
    DRAFT = "draft"
    PENDING_REVIEW = "pending_review"
    APPROVED = "approved"
    PUBLISHED = "published"
    REJECTED = "rejected"
    ARCHIVED = "archived"


class NewsStatus(str, enum.Enum):
    """莱茵新闻文章状态（6 态，03-backend.md §1.3 / 00-方案总览 D1 裁决）

    DB 列 ``news_articles.status`` 为 ``String(20)``，存 value，不建 PG 枚举、
    不建 CHECK 约束；应用层用本枚举校验。
    """

    DRAFT = "draft"
    PENDING_REVIEW = "pending_review"
    SCHEDULED = "scheduled"
    PUBLISHED = "published"
    OFFLINE = "offline"
    ARCHIVED = "archived"


class ExperimentStatus(str, enum.Enum):
    PLANNED = "planned"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class WorkflowStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    FAILED = "failed"


class TaskStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"


class NotificationType(str, enum.Enum):
    SYSTEM = "system"
    FORMULA_REVIEW = "formula_review"
    EXPERIMENT_COMPLETE = "experiment_complete"
    AI_TASK_DONE = "ai_task_done"
    DATA_SYNC = "data_sync"


class NotificationStatus(str, enum.Enum):
    UNREAD = "unread"
    READ = "read"
    ARCHIVED = "archived"


class DeviceType(str, enum.Enum):
    WEB = "web"
    IOS = "ios"
    ANDROID = "android"
    DESKTOP = "desktop"


class TeamRole(str, enum.Enum):
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    GUEST = "guest"


class SyncAction(str, enum.Enum):
    CREATE = "create"
    UPDATE = "update"
    DELETE = "delete"
    CONFLICT = "conflict"
    MERGE = "merge"


class SyncStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    CONFLICT = "conflict"


class SuggestionType(str, enum.Enum):
    INGREDIENT_REPLACEMENT = "ingredient_replacement"
    PROCESS_IMPROVEMENT = "process_improvement"
    COST_OPTIMIZATION = "cost_optimization"
    NUTRITION_ENHANCEMENT = "nutrition_enhancement"
    TASTE_ADJUSTMENT = "taste_adjustment"


# ──────────── 数据分类（ADR-003） ────────────


class DataClassification(str, enum.Enum):
    """
    四层数据分类模型

    L1 PUBLIC   — 公开数据，基本安全防护
    L2 INTERNAL — 内部数据，访问控制
    L3 SECRET   — 机密数据，加密 + 角色隔离
    L4 TOP_SECRET — 绝密数据，全量审计 + 动态水印
    """
    PUBLIC = "public"
    INTERNAL = "internal"
    SECRET = "secret"
    TOP_SECRET = "top_secret"


# ──────────── 批记录与追溯模块（Phase 1） ────────────


class BatchStatus(str, enum.Enum):
    PLANNED = "planned"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    CLOSED = "closed"


class SampleType(str, enum.Enum):
    QC = "qc"
    STABILITY = "stability"
    PILOT = "pilot"
    RETENTION = "retention"


class TestResult(str, enum.Enum):
    PASS = "pass"
    FAIL = "fail"
    WARN = "warn"
    PENDING = "pending"


class IngredientLotStatus(str, enum.Enum):
    AVAILABLE = "available"
    HELD = "held"
    USED = "used"
    EXPIRED = "expired"
    QUARANTINED = "quarantined"


class CustomFieldType(str, enum.Enum):
    TEXT = "text"
    NUMBER = "number"
    DATE = "date"
    SELECT = "select"
    BOOLEAN = "boolean"
    EMAIL = "email"
    PHONE = "phone"
    URL = "url"


class CustomFieldEntity(str, enum.Enum):
    INGREDIENT = "ingredient"
    FORMULA = "formula"
    SAMPLE = "sample"
    BATCH = "batch"
    TEST_REPORT = "test_report"


class ProjectPhase(str, enum.Enum):
    BRIEF = "brief"
    DISCOVERY = "discovery"
    DESIGN = "design"
    DEVELOPMENT = "development"
    SCALE_UP = "scale_up"
    LAUNCH = "launch"
    ARCHIVED = "archived"
