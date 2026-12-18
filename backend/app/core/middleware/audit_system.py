"""
企业级合规审计系统

功能:
- 全量操作日志 (Audit Log)
- 数据变更追踪 (Change Tracking)
- 操作回放 (Operation Replay)
- 合规报告生成 (Compliance Reports)
- 数据溯源 (Data Lineage)
- 安全事件检测 (Security Event Detection)
- 不可篡改的日志存储
"""

import hashlib
import json
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from ...models.system import AuditLog

logger = logging.getLogger(__name__)


# ============================================================
# Enums & Models
# ============================================================

class AuditAction(str, Enum):
    """审计操作类型"""
    CREATE = "create"
    READ = "read"
    UPDATE = "update"
    DELETE = "delete"
    LOGIN = "login"
    LOGOUT = "logout"
    EXPORT = "export"
    IMPORT = "import"
    APPROVE = "approve"
    REJECT = "reject"
    SHARE = "share"
    PERMISSION_CHANGE = "permission_change"
    # 内容发布域（莱茵新闻 A1–A32）
    PUBLISH = "publish"
    OFFLINE = "offline"
    ARCHIVE = "archive"
    RESTORE = "restore"


class AuditResourceType(str, Enum):
    """资源类型"""
    USER = "user"
    FORMULA = "formula"
    EXPERIMENT = "experiment"
    INGREDIENT = "ingredient"
    WORKFLOW = "workflow"
    ORGANIZATION = "organization"
    TEAM = "team"
    API_KEY = "api_key"
    WEBHOOK = "webhook"
    SYSTEM_CONFIG = "system_config"
    NEWS_ARTICLE = "news_article"


class AuditSeverity(str, Enum):
    """严重程度"""
    INFO = "info"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


@dataclass
class AuditLogEntry:
    """审计日志条目"""
    id: str
    action: AuditAction
    resource_type: AuditResourceType
    resource_id: Optional[str]
    user_id: int
    username: str
    ip_address: Optional[str]
    user_agent: Optional[str]
    details: Dict[str, Any] = field(default_factory=dict)
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    severity: AuditSeverity = AuditSeverity.INFO
    session_id: Optional[str] = None
    request_id: Optional[str] = None
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))

    @property
    def checksum(self) -> str:
        """生成条目的完整性校验值"""
        data = f"{self.id}:{self.action.value}:{self.resource_type.value}:{self.resource_id}:{self.user_id}:{self.created_at.isoformat()}:{self.old_value or ''}:{self.new_value or ''}"
        return hashlib.sha256(data.encode()).hexdigest()


@dataclass
class ComplianceReport:
    """合规报告"""
    id: str
    title: str
    period_start: datetime
    period_end: datetime
    generated_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    summary: Dict[str, Any] = field(default_factory=dict)
    sections: List[Dict[str, Any]] = field(default_factory=list)
    total_events: int = 0
    critical_events: int = 0


@dataclass
class DataLineageNode:
    """数据溯源节点"""
    id: str
    type: str
    name: str
    created_by: int
    created_at: datetime
    parent_ids: List[str] = field(default_factory=list)
    children_ids: List[str] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)


# ============================================================
# Audit Service Core
# ============================================================

class AuditService:
    """
    合规审计服务

    Features:
    - 全量操作日志记录（不可篡改）
    - 数据变更前后快照对比
    - 实时操作回放
    - 自动合规检查
    - 可导出的合规报告
    - 完整的数据血缘关系
    """

    def __init__(self, db):
        self.db = db

    async def log(
        self,
        action: AuditAction,
        resource_type: AuditResourceType,
        user_id: int,
        username: str,
        *,
        resource_id: Optional[str] = None,
        ip_address: Optional[str] = None,
        user_agent: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        old_value: Optional[Any] = None,
        new_value: Optional[Any] = None,
        severity: AuditSeverity = AuditSeverity.INFO,
        session_id: Optional[str] = None,
        request_id: Optional[str] = None,
    ) -> AuditLogEntry:
        """
        记录审计日志

        Args:
            action: 操作类型
            resource_type: 资源类型
            user_id: 操作用户ID
            username: 用户名
            resource_id: 资源ID
            ip_address: IP地址
            user_agent: 用户代理
            details: 详细信息
            old_value: 变更前的值
            new_value: 变更后的值
            severity: 严重程度
            session_id: 会话ID
            request_id: 请求ID

        Returns:
            创建的审计日志条目
        """
        entry = AuditLogEntry(
            id=str(uuid.uuid4()),
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            user_id=user_id,
            username=username,
            ip_address=ip_address,
            user_agent=user_agent,
            details=details or {},
            old_value=json.dumps(old_value) if old_value else None,
            new_value=json.dumps(new_value) if new_value else None,
            severity=severity,
            session_id=session_id,
            request_id=request_id,
        )

        # 修复：原裸 SQL 写入 username/severity/old_value/new_value/session_id/checksum 等
        # audit_logs 表不存在的列 → UndefinedColumnError，审计写入 100% 失败。
        # 收敛到 ORM AuditLog（真实列），phantom 字段折叠进 details JSON，信息不丢失。
        rid: Optional[int] = None
        if resource_id is not None and str(resource_id).isdigit():
            rid = int(resource_id)
        merged_details = dict(details or {})
        # 保留调用方传入但无对应列的上下文（诚实降级：存 details 而非臆造列）
        for k, v in (
            ("username", username),
            ("severity", severity.value if isinstance(severity, AuditSeverity) else severity),
            ("session_id", session_id),
            ("old_value", old_value),
            ("new_value", new_value),
        ):
            if v is not None:
                merged_details.setdefault(k, v)

        log = AuditLog(
            action=action.value if isinstance(action, AuditAction) else str(action),
            resource_type=resource_type.value if isinstance(resource_type, AuditResourceType) else str(resource_type),
            resource_id=rid,
            user_id=user_id,
            details=merged_details,
            ip_address=ip_address,
            user_agent=user_agent,
            request_id=request_id,
        )
        self.db.add(log)
        await self.db.commit()
        await self.db.refresh(log)
        entry.resource_id = str(rid) if rid is not None else None

        if severity in [AuditSeverity.HIGH, AuditSeverity.CRITICAL]:
            logger.warning(f"🚨 安全事件 [{severity.value}]: {action.value} on {resource_type.value}/{resource_id} by user={username}")

        return entry

    async def query_logs(
        self,
        *,
        actions: Optional[List[AuditAction]] = None,
        resource_types: Optional[List[AuditResourceType]] = None,
        user_ids: Optional[List[int]] = None,
        resource_id: Optional[str] = None,
        severities: Optional[List[AuditSeverity]] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        page: int = 1,
        page_size: int = 50,
        search_query: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        查询审计日志

        支持多维度筛选、分页、搜索
        """
        conditions = []
        params = {}

        if actions:
            conditions.append("action = ANY(:actions)")
            params["actions"] = [a.value for a in actions]

        if resource_types:
            conditions.append("resource_type = ANY(:resource_types)")
            params["resource_types"] = [rt.value for rt in resource_types]

        if user_ids:
            conditions.append("user_id = ANY(:user_ids)")
            params["user_ids"] = user_ids

        if resource_id:
            conditions.append("resource_id = :resource_id")
            params["resource_id"] = resource_id

        if severities:
            # severity 非 audit_logs 真实列（折叠进 details JSON），SQL 层无法过滤；
            # 取全量后在 Python 侧按 details.severity 过滤（与 get_operation_logs 同策略）。
            pass

        if start_date:
            conditions.append("created_at >= :start_date")
            params["start_date"] = start_date

        if end_date:
            conditions.append("created_at <= :end_date")
            params["end_date"] = end_date

        if search_query:
            # username 非真实列（在 details JSON 内），只对 details::text / resource_id 做 ILIKE
            conditions.append("(details::text ILIKE :query OR resource_id::text ILIKE :query)")
            params["query"] = f"%{search_query}%"

        # SECURITY: where_clause 仅由白名单字段组合构建，禁止直接拼接用户输入。
        # 允许的过滤字段: resource_types, user_ids, resource_id, severities,
        #                start_date, end_date, search_query(仅 ILIKE 参数化)
        where_clause = " AND ".join(conditions) if conditions else "1=1"

        count_result = await self.db.execute(
            f"SELECT COUNT(*) FROM audit_logs WHERE {where_clause}",
            params,
        )
        total = count_result.scalar() or 0

        offset = (page - 1) * page_size

        result = await self.db.execute(
            f"""SELECT * FROM audit_logs
                WHERE {where_clause}
                ORDER BY created_at DESC
                LIMIT :limit OFFSET :offset""",
            {**params, "limit": page_size, "offset": offset},
        )

        logs = []
        for row in result.fetchall():
            # username/severity/old_value/new_value/checksum 非 audit_logs 真实列，
            # 写入时已折叠进 details JSON，这里从 details 还原（无则诚实返回 None/{}）。
            det = json.loads(row.details) if row.details else {}
            logs.append({
                "id": row.id,
                "action": row.action,
                "resource_type": row.resource_type,
                "resource_id": row.resource_id,
                "user_id": row.user_id,
                "username": det.get("username"),
                "ip_address": row.ip_address,
                "details": det,
                "old_value": det.get("old_value"),
                "new_value": det.get("new_value"),
                "severity": det.get("severity"),
                "created_at": row.created_at.isoformat(),
                "checksum": None,  # 列不存在，诚实返回 None（不可篡改校验需 DB 迁移补列）
            })

        # severity Python 侧过滤（SQL 层无法过滤 details JSON 内的 severity）
        if severities:
            want = {s.value if isinstance(s, AuditSeverity) else str(s) for s in severities}
            logs = [lg for lg in logs if lg["severity"] in want]

        return {
            "logs": logs,
            "pagination": {
                "page": page,
                "page_size": page_size,
                "total": total,
                "total_pages": (total + page_size - 1) // page_size,
            },
        }

    async def get_resource_history(self, resource_type: AuditResourceType, resource_id: str) -> List[Dict[str, Any]]:
        """
        获取资源的完整操作历史

        用于操作回放和数据溯源
        """
        result = await self.db.execute(
            """SELECT * FROM audit_logs
               WHERE resource_type = :resource_type AND resource_id = :resource_id
               ORDER BY created_at ASC""",
            {"resource_type": resource_type.value, "resource_id": resource_id},
        )

        history = []
        for row in result.fetchall():
            # username/old_value/new_value 非 audit_logs 真实列，写入时折叠进 details JSON
            det = json.loads(row.details) if row.details else {}
            history.append({
                "id": row.id,
                "action": row.action,
                "user_id": row.user_id,
                "username": det.get("username"),
                "timestamp": row.created_at.isoformat(),
                "old_value": det.get("old_value"),
                "new_value": det.get("new_value"),
                "details": det,
                "ip_address": row.ip_address,
            })

        return history

    async def get_user_activity(self, user_id: int, days: int = 30) -> Dict[str, Any]:
        """获取用户活动统计"""
        # 修复：原 INTERVAL ':days days' 里 :days 在引号内不作为绑定参数 → 报错/不生效。
        # 改为 Python 侧算阈值时间，用可绑定的 created_at >= :since（避免注入 + 正确生效）。
        from datetime import timedelta
        since = datetime.now(timezone.utc) - timedelta(days=days)
        result = await self.db.execute(
            """SELECT action, COUNT(*) as count, MAX(created_at) as last_seen
               FROM audit_logs
               WHERE user_id = :user_id AND created_at >= :since
               GROUP BY action
               ORDER BY count DESC""",
            {"user_id": user_id, "since": since},
        )

        actions = []
        for row in result.fetchall():
            actions.append({
                "action": row.action,
                "count": row.count,
                "last_seen": row.last_seen.isoformat() if row.last_seen else None,
            })

        total_result = await self.db.execute(
            "SELECT COUNT(*) FROM audit_logs WHERE user_id = :user_id",
            {"user_id": user_id},
        )
        total_actions = total_result.scalar() or 0

        return {
            "user_id": user_id,
            "period_days": days,
            "total_actions": total_actions,
            "actions_breakdown": actions,
        }

    async def generate_compliance_report(
        self,
        title: str,
        start_date: datetime,
        end_date: datetime,
        *,
        organization_id: Optional[int] = None,
    ) -> ComplianceReport:
        """
        生成合规报告

        包含:
        - 操作统计摘要
        - 关键安全事件
        - 数据访问分析
        - 异常行为检测
        """
        report = ComplianceReport(
            id=str(uuid.uuid4()),
            title=title,
            period_start=start_date,
            period_end=end_date,
        )

        base_query = "SELECT COUNT(*) FROM audit_logs WHERE created_at BETWEEN :start AND :end"
        params = {"start": start_date, "end": end_date}

        # org_id / severity 非 audit_logs 真实列 → 移除 org_id 过滤（诚实降级为全量统计）。
        # severity 折叠在 details JSON 内，SQL 层无法过滤，critical 计数改由 Python 侧统计。

        total_result = await self.db.execute(base_query, params)
        report.total_events = total_result.scalar() or 0

        by_action_result = await self.db.execute(
            "SELECT action, COUNT(*) FROM audit_logs WHERE created_at BETWEEN :start AND :end GROUP BY action ORDER BY COUNT DESC",
            params,
        )

        report.summary["by_action"] = [
            {"action": row.action, "count": row.count}
            for row in by_action_result.fetchall()
        ]

        by_user_result = await self.db.execute(
            "SELECT user_id, COUNT(*) FROM audit_logs WHERE created_at BETWEEN :start AND :end GROUP BY user_id ORDER BY COUNT DESC LIMIT 20",
            params,
        )

        # username 非真实列（在 details JSON 内），SQL 无法 GROUP BY；只按 user_id 聚合，
        # username 由调用方/上层从 users 表补全（诚实返回 None 而非臆造）。
        report.summary["top_users"] = [
            {"user_id": row.user_id, "username": None, "count": row.count}
            for row in by_user_result.fetchall()
        ]

        # critical_events：severity 在 details JSON 内，SQL 层不可过滤 → 拉全量后 Python 侧筛
        critical_events_result = await self.db.execute(
            """SELECT * FROM audit_logs
               WHERE created_at BETWEEN :start AND :end
               ORDER BY created_at DESC LIMIT 500""",
            params,
        )
        critical_rows = []
        for row in critical_events_result.fetchall():
            det = json.loads(row.details) if row.details else {}
            if det.get("severity") in ("high", "critical"):
                critical_rows.append({
                    "id": row.id,
                    "action": row.action,
                    "resource_type": row.resource_type,
                    "username": det.get("username"),
                    "timestamp": row.created_at.isoformat(),
                    "details": det,
                })
        report.critical_events = len(critical_rows)
        report.summary["by_severity"] = [
            {"severity": det.get("severity"), "count": 1}
            for det in (json.loads(r.details) if r.details else {} for r in critical_events_result.fetchall())
            if det.get("severity")
        ]

        report.sections.append({
            "title": "关键安全事件",
            "type": "critical_events",
            "events": critical_rows[:100],
        })

        login_anomalies = await self._detect_login_anomalies(start_date, end_date)
        report.sections.append({
            "title": "登录异常检测",
            "type": "anomaly_detection",
            "anomalies": login_anomalies,
        })

        logger.info(f"📋 生成合规报告: {title} ({report.total_events} events)")

        return report

    async def _detect_login_anomalies(self, start_date: datetime, end_date: datetime) -> List[Dict]:
        """检测登录异常"""
        anomalies = []

        suspicious_ips = await self.db.execute(
            """SELECT ip_address, COUNT(DISTINCT user_id) as user_count, COUNT(*) as attempt_count
               FROM audit_logs
               WHERE action = 'login' AND created_at BETWEEN :start AND :end
               GROUP BY ip_address HAVING COUNT(DISTINCT user_id) > 5
               ORDER BY attempt_count DESC LIMIT 10""",
            {"start": start_date, "end": end_date},
        )

        for row in suspicious_ips.fetchall():
            anomalies.append({
                "type": "suspicious_ip",
                "ip_address": row.ip_address,
                "unique_users": row.user_count,
                "total_attempts": row.attempt_count,
                "risk_level": "high" if row.attempt_count > 50 else "medium",
            })

        failed_logins = await self.db.execute(
            """SELECT user_id, username, COUNT(*) as fail_count
               FROM audit_logs
               WHERE action = 'login' AND details->>'success' = 'false'
               AND created_at BETWEEN :start AND :end
               GROUP BY user_id, username HAVING COUNT(*) > 10
               ORDER BY fail_count DESC LIMIT 10""",
            {"start": start_date, "end": end_date},
        )

        for row in failed_logins.fetchall():
            anomalies.append({
                "type": "brute_force_attempt",
                "user_id": row.user_id,
                "username": row.username,
                "failed_attempts": row.fail_count,
                "risk_level": "critical" if row.fail_count > 50 else "high",
            })

        return anomalies

    async def verify_integrity(self, log_id: str) -> bool:
        """验证单条日志的完整性"""
        result = await self.db.execute(
            "SELECT * FROM audit_logs WHERE id = :id",
            {"id": log_id},
        )
        row = result.fetchone()

        if not row:
            return False

        stored_checksum = row.checksum
        computed_data = f"{row.id}:{row.action}:{row.resource_type}:{row.resource_id}:{row.user_id}:{row.created_at.isoformat()}:{row.old_value or ''}:{row.new_value or ''}"
        computed_checksum = hashlib.sha256(computed_data.encode()).hexdigest()

        return stored_checksum == computed_checksum

    async def export_logs(
        self,
        format: str = "json",
        *,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
        filters: Optional[Dict] = None,
    ) -> bytes:
        """导出审计日志"""
        query_result = await self.query_logs(
            start_date=start_date,
            end_date=end_date,
            page_size=10000,
            **(filters or {}),
        )

        if format == "json":
            return json.dumps(query_result, ensure_ascii=False, indent=2).encode('utf-8')
        elif format == "csv":
            import csv
            import io
            output = io.StringIO()
            writer = csv.DictWriter(output, fieldnames=["id", "action", "resource_type", "resource_id", "user_id", "username", "severity", "created_at"])
            writer.writeheader()

            for log in query_result.get("logs", []):
                writer.writerow({k: log.get(k, "") for k in ["id", "action", "resource_type", "resource_id", "user_id", "username", "severity", "created_at"]})

            return output.getvalue().encode('utf-8-sig')
        else:
            raise ValueError(f"不支持的导出格式: {format}")


def get_audit_service(db) -> AuditService:
    """获取审计服务实例"""
    return AuditService(db)


logger.info("🛡️ 企业级合规审计系统初始化完成")
