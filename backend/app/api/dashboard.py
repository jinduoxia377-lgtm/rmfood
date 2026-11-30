"""
# RMFOOD 配方设计平台 - 仪表盘统计 API
提供配方、实验、用户的综合统计数据和趋势数据

使用 text() 查询避免 ORM 枚举类型与数据库 varchar 列不匹配问题。
P1-12：逐日统计改为 GROUP BY date(created_at) 聚合，SQL 往返次数从 O(N×2) 降为 O(1)；
       Python 侧补全缺失日期（0 值填充），响应结构与旧实现保持一致。
       注：date() 提取依赖 PostgreSQL；SQLite（测试库）下会抛异常，
       生产环境为 PostgreSQL，该异常路径不影响线上行为。
"""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from ..api.deps import get_current_user, get_db_session
from ..core.multi_tenant.org_resolver import resolve_effective_org_id
from ..core.multi_tenant.tenant_security import TenantContext, require_tenant
from ..models.models import User

router = APIRouter(prefix="/dashboard", tags=["仪表盘"])

# 默认状态分布（用于填充空值）
FORMULA_STATUS_DEFAULTS = ["draft", "pending_review", "approved", "published", "rejected", "archived"]
EXPERIMENT_STATUS_DEFAULTS = ["planned", "in_progress", "completed", "failed", "cancelled"]
USER_ROLE_DEFAULTS = ["guest", "researcher", "formulator", "reviewer", "admin"]


@router.get("/statistics", summary="综合统计数据")
async def get_statistics(
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    tenant: TenantContext = Depends(require_tenant),
):
    """
    返回仪表盘综合统计数据：
    - 配方总数及按状态分布
    - 实验总数及按状态分布
    - 用户总数及按角色分布
    - 最近30天每日新增配方和实验数量

    P0-4：多租户隔离——按当前有效组织 ID 过滤（原实现裸 SQL count 无 org 过滤，
    导致跨租户聚合泄露）；无有效组织时禁止全平台聚合。
    """
    # 多租户隔离：解析当前请求的有效组织 ID（Cookie 认证兼容）
    org_id = await resolve_effective_org_id(tenant.org_id, current_user, db)
    if org_id is None:
        raise HTTPException(
            status_code=403,
            detail="缺少组织租户上下文，禁止全平台数据聚合",
        )

    # P2-3：原实现为 8 条独立 await（串行 8 次数据库往返），延迟线性累加
    # （实测登录态 cold ~1.1s，稳态 0.13-0.29s）。合并为单条 UNION ALL，
    # 一次往返取回全部 8 个标量/分布，响应结构与旧实现完全一致。
    # 每个子查询带 entity 列区分来源；同 entity 内先 total 行（status 为 NULL）
    # 再分布行（status 为具体值），Python 侧按出现顺序拆分。
    today = datetime.now().date()
    start_date = today - timedelta(days=29)
    stats_sql = text("""
        SELECT 'formula_total' AS entity, NULL::varchar AS status, count(*) AS c
            FROM formulas WHERE organization_id = :org
        UNION ALL
        SELECT 'formula_status', status::varchar, count(*) FROM formulas WHERE organization_id = :org GROUP BY status
        UNION ALL
        SELECT 'experiment_total', NULL::varchar, count(*) FROM experiments WHERE organization_id = :org
        UNION ALL
        SELECT 'experiment_status', status::varchar, count(*) FROM experiments WHERE organization_id = :org GROUP BY status
        UNION ALL
        SELECT 'user_total', NULL::varchar, count(*) FROM users WHERE organization_id = :org
        UNION ALL
        SELECT 'user_role', role::varchar, count(*) FROM users WHERE organization_id = :org GROUP BY role
        UNION ALL
        SELECT 'formula_daily', date(created_at)::varchar, count(*)
            FROM formulas
            WHERE created_at >= :start AND organization_id = :org
            GROUP BY date(created_at)
        UNION ALL
        SELECT 'experiment_daily', date(created_at)::varchar, count(*)
            FROM experiments
            WHERE created_at >= :start AND organization_id = :org
            GROUP BY date(created_at)
    """)
    stats_result = await db.execute(stats_sql, {"org": org_id, "start": start_date})

    formula_total = 0
    experiment_total = 0
    user_total = 0
    formula_status_map = {s: 0 for s in FORMULA_STATUS_DEFAULTS}
    experiment_status_map = {s: 0 for s in EXPERIMENT_STATUS_DEFAULTS}
    user_role_map = {r: 0 for r in USER_ROLE_DEFAULTS}
    formula_by_day: dict = {}
    experiment_by_day: dict = {}

    for entity, status_val, count in stats_result.all():
        if entity == "formula_total":
            formula_total = count or 0
        elif entity == "experiment_total":
            experiment_total = count or 0
        elif entity == "user_total":
            user_total = count or 0
        elif entity == "formula_status":
            formula_status_map[str(status_val)] = count
        elif entity == "experiment_status":
            experiment_status_map[str(status_val)] = count
        elif entity == "user_role":
            user_role_map[str(status_val)] = count
        elif entity == "formula_daily":
            formula_by_day[status_val] = count
        elif entity == "experiment_daily":
            experiment_by_day[status_val] = count

    recent_activity = []
    for i in range(30):
        day = start_date + timedelta(days=i)
        # SQL 侧 date(created_at)::varchar 存的是 ISO 字符串键，故用 isoformat() 查找
        day_key = day.isoformat()
        recent_activity.append({
            "date": day_key,
            "formulas": formula_by_day.get(day_key, 0),
            "experiments": experiment_by_day.get(day_key, 0),
        })

    return {
        "formulas": {
            "total": formula_total,
            "by_status": formula_status_map,
        },
        "experiments": {
            "total": experiment_total,
            "by_status": experiment_status_map,
        },
        "users": {
            "total": user_total,
            "by_role": user_role_map,
        },
        "recent_activity": recent_activity,
    }


@router.get("/trends", summary="趋势数据（折线图）")
async def get_trends(
    period: str = Query(
        default="30d",
        pattern="^(7d|30d|90d)$",
        description="时间周期: 7d / 30d / 90d",
    ),
    db: AsyncSession = Depends(get_db_session),
    current_user: User = Depends(get_current_user),
    tenant: TenantContext = Depends(require_tenant),
):
    """
    返回趋势数据（用于折线图）：
    - 每日新增配方数
    - 每日新增实验数
    - 每日批准配方数

    P0-4：多租户隔离——按当前有效组织 ID 过滤（原实现裸 SQL 无 org 过滤）。
    """
    days_map = {"7d": 7, "30d": 30, "90d": 90}
    days = days_map.get(period, 30)

    # 多租户隔离：解析当前请求的有效组织 ID（Cookie 认证兼容）
    org_id = await resolve_effective_org_id(tenant.org_id, current_user, db)
    if org_id is None:
        raise HTTPException(
            status_code=403,
            detail="缺少组织租户上下文，禁止全平台数据聚合",
        )

    today = datetime.now().date()
    start_date = today - timedelta(days=days - 1)

    # P1-12：3 条 GROUP BY 聚合 SQL 替代逐日 N×3 次往返（30d=90 次 → 3 次）
    formula_daily = await db.execute(text("""
        SELECT date(created_at) AS d, count(*) AS c
        FROM formulas
        WHERE created_at >= :start AND organization_id = :org_id
        GROUP BY date(created_at)
        ORDER BY d
    """), {"start": start_date, "org_id": org_id})
    experiment_daily = await db.execute(text("""
        SELECT date(created_at) AS d, count(*) AS c
        FROM experiments
        WHERE created_at >= :start AND organization_id = :org_id
        GROUP BY date(created_at)
        ORDER BY d
    """), {"start": start_date, "org_id": org_id})
    formula_approved_daily = await db.execute(text("""
        SELECT date(created_at) AS d, count(*) AS c
        FROM formulas
        WHERE status = 'approved' AND created_at >= :start AND organization_id = :org_id
        GROUP BY date(created_at)
        ORDER BY d
    """), {"start": start_date, "org_id": org_id})

    f_by_day = {row[0]: row[1] for row in formula_daily.all()}
    e_by_day = {row[0]: row[1] for row in experiment_daily.all()}
    fa_by_day = {row[0]: row[1] for row in formula_approved_daily.all()}

    data = []
    for i in range(days):
        day = start_date + timedelta(days=i)
        data.append({
            "date": day.isoformat(),
            "formulas_created": f_by_day.get(day, 0),
            "experiments_created": e_by_day.get(day, 0),
            "formulas_approved": fa_by_day.get(day, 0),
        })

    return {
        "period": period,
        "data": data,
    }
