"""
AI 用量统计 API（Phase 3）

- GET /api/v1/usage/stats  用量汇总（今日/本周/总计 + 按 Bot 分组）
- GET /api/v1/usage/recent  最近用量记录
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ...core.multi_tenant.tenant_security import (
    TenantContext,
    require_tenant,
    resolve_effective_tenant_id,
)
from ...models import User
from ...models.usage import AiBotUsage
from ..deps import get_current_active_user, get_db_session

router = APIRouter(prefix="/usage", tags=["AI 用量统计"])


def _start_of_day() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


@router.get("/stats", summary="AI 用量汇总")
async def usage_stats(
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    # P2-4 修复：用量统计按当前用户过滤（此前仅按 tenant 过滤，global 模式下
    # 所有用户共享同一统计）。前端展示"我的用量"，user 维度与前端一致。
    user_id = user.id if user else 0
    today = _start_of_day()
    week_start = today - timedelta(days=today.weekday())

    async def _sum_from(cond):
        row = (await db.execute(
            select(
                func.coalesce(func.sum(AiBotUsage.prompt_tokens), 0),
                func.coalesce(func.sum(AiBotUsage.completion_tokens), 0),
                func.count(AiBotUsage.id),
            ).where(AiBotUsage.tenant_id == tenant_id, AiBotUsage.user_id == user_id, cond)
        )).one()
        return {
            "prompt_tokens": int(row[0]),
            "completion_tokens": int(row[1]),
            "total_tokens": int(row[0]) + int(row[1]),
            "calls": int(row[2]),
        }

    today_stats = await _sum_from(AiBotUsage.created_at >= today)
    week_stats = await _sum_from(AiBotUsage.created_at >= week_start)

    # 按 Bot 分组（最近 7 天）
    rows = (await db.execute(
        select(
            AiBotUsage.bot_id,
            func.coalesce(func.sum(AiBotUsage.prompt_tokens), 0),
            func.coalesce(func.sum(AiBotUsage.completion_tokens), 0),
            func.count(AiBotUsage.id),
        )
        .where(
            AiBotUsage.tenant_id == tenant_id,
            AiBotUsage.user_id == user_id,
            AiBotUsage.created_at >= week_start,
        )
        .group_by(AiBotUsage.bot_id)
        .order_by(func.sum(AiBotUsage.completion_tokens).desc())
        .limit(20)
    )).all()

    return {
        "success": True,
        "today": today_stats,
        "week": week_stats,
        "by_bot": [
            {
                "bot_id": r[0],
                "prompt_tokens": int(r[1]),
                "completion_tokens": int(r[2]),
                "total_tokens": int(r[1]) + int(r[2]),
                "calls": int(r[3]),
            }
            for r in rows
        ],
    }


@router.get("/recent", summary="最近用量记录")
async def usage_recent(
    limit: int = Query(20, ge=1, le=100),
    page: int = Query(1, ge=1, description="页码（从 1 开始）"),
    start_time: datetime | None = Query(None, description="起始时间（ISO8601，含）"),
    end_time: datetime | None = Query(None, description="结束时间（ISO8601，含）"),
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db_session),
):
    # P2-4 修复：按当前用户过滤；P2-6 修复：分页兜底 + 时间范围过滤。
    tenant_id = resolve_effective_tenant_id(user)
    user_id = user.id if user else 0
    offset = (page - 1) * limit

    conds = [AiBotUsage.tenant_id == tenant_id, AiBotUsage.user_id == user_id]
    if start_time is not None:
        conds.append(AiBotUsage.created_at >= start_time)
    if end_time is not None:
        conds.append(AiBotUsage.created_at <= end_time)

    total = (await db.execute(
        select(func.count()).select_from(AiBotUsage).where(*conds)
    )).scalar_one()

    rows = (await db.execute(
        select(AiBotUsage)
        .where(*conds)
        .order_by(AiBotUsage.created_at.desc())
        .offset(offset)
        .limit(limit)
    )).scalars().all()
    return {
        "success": True,
        "items": [r.to_dict() for r in rows],
        "total": int(total or 0),
        "page": page,
        "page_size": limit,
        "has_more": offset + len(rows) < int(total or 0),
    }
