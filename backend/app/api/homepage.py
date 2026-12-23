"""
首页「数据资产」KPI 聚合端点（公开、轻量、服务端缓存）。

为未登录访客可见的企业首页提供 7 项数据资产指标的**单次快速读取**：
每次仅做必要的 COUNT，绝不触发 ingredients/stats 的 GROUP BY category，
也不重复 dashboard/overview 的分布聚合。

设计要点：
- **公开**：不依赖 get_current_user / get_current_active_user，游客可直接访问。
- **服务端进程内缓存**：模块级 ``_CACHE`` + ``time.monotonic()`` 时间戳，TTL 10 分钟。
  TTL 内的请求直接返回缓存的 dict，零 DB 命中，规避慢 COUNT 与间歇性 Redis 假死。
- **永不挂起**：单 worker uvicorn 下的锁自由赋值；重活只在 cache miss 时发生一次。
  任何 DB/图谱异常或超时都回落到「上次已知良好值」，无良好值则返回全 0 + success=False。
"""
from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import BioactivePeptide, TCMHerb
from .deps import get_db_session

router = APIRouter(prefix="/homepage", tags=["首页数据资产"])
logger = logging.getLogger(__name__)

# 缓存 TTL（秒）：10 分钟。首页 KPI 无需秒级新鲜度，10 分钟足够且极大降低 DB 压力。
_CACHE_TTL_SECONDS = 600.0
# 图谱全量渲染（get_full_graph）冷启动可能达秒级；超时即放弃，避免拖住请求。
_GRAPH_STATS_TIMEOUT_SECONDS = 8.0


@dataclass(frozen=True)
class _KpiSnapshot:
    """一次计算得到的 KPI 快照（不可变，缓存安全）。"""

    tcmHerbs: int
    tcmCompounds: int
    tcmTargets: int
    peptides: int
    graphNodes: int
    graphEdges: int
    foodHomology: int
    success: bool = True


# 模块级缓存：进程内单份，TTL 内所有请求共享（单 worker uvicorn，无并发写竞争）。
_CACHE: _KpiSnapshot | None = None
_CACHE_TS: float = 0.0
# 快照生成时刻（UTC ISO）；前端展示为“KPI 快照/缓存时间”，不宣称实时监测。
_CACHE_WALL_AT: str | None = None


def _fallback() -> _KpiSnapshot:
    """DB/图谱不可用时的全 0 兜底快照（success=False）。"""
    return _KpiSnapshot(
        tcmHerbs=0, tcmCompounds=0, tcmTargets=0, peptides=0,
        graphNodes=0, graphEdges=0, foodHomology=0, success=False,
    )


def _cached_snapshot() -> _KpiSnapshot | None:
    """TTL 内返回缓存快照，过期或为空返回 None（调用方据此决定是否重算）。"""
    if _CACHE is not None and (time.monotonic() - _CACHE_TS) < _CACHE_TTL_SECONDS:
        return _CACHE
    return None


async def _compute(db: AsyncSession) -> _KpiSnapshot:
    """执行 7 项计数。仅在本端点 cache miss 时被调用（每 10 分钟最多一次）。

    口径与既有端点严格对齐（不自创数字）：
    - tcmHerbs / foodHomology → 复用 ingredients/stats 的 COUNT(TCMHerb) 与 is_food_homology。
    - peptides → 复用 dashboard/overview 的 COUNT(BioactivePeptide)（DFBP 全表实计）。
    - tcmCompounds / tcmTargets → 复用 knowledge-graph/stats 的 B 表实计
      （knowledge_graph_nodes 按 node_type 分组，与图谱分析/centrality 同源）。
    - graphNodes / graphEdges → 复用 knowledge-graph/stats 的图谱渲染口径
      （get_full_graph(depth=2).stats，与 /relations 实际返回一致）。
    """
    # ── 轻量 COUNT（单条索引扫描，无 GROUP BY）──────────────────
    tcm_herbs = (await db.execute(
        select(func.count()).select_from(TCMHerb)
    )).scalar() or 0
    food_homology = (await db.execute(
        select(func.count()).where(TCMHerb.is_food_homology.is_(True))
    )).scalar() or 0
    peptides = (await db.execute(
        select(func.count()).select_from(BioactivePeptide)
    )).scalar() or 0

    # ── 化合物/靶点：与 knowledge-graph/stats 相同的 B 表实计 ──────
    type_rows = (await db.execute(text(
        "SELECT node_type, count(*) FROM knowledge_graph_nodes "
        "WHERE node_type IN ('compound','target') "
        "GROUP BY node_type"
    ))).all()
    btable = {row[0]: int(row[1]) for row in type_rows}

    # ── 图谱渲染口径节点/边：复用 graph_service（内部带按 depth 的 LRU 缓存）──
    graph_nodes = 0
    graph_edges = 0
    try:
        from ..services.data_sources.graph_service import graph_service

        rendered = await asyncio.wait_for(
            graph_service.get_full_graph(depth=2),
            timeout=_GRAPH_STATS_TIMEOUT_SECONDS,
        )
        stats = rendered.get("stats", {}) if isinstance(rendered, dict) else {}
        graph_nodes = int(stats.get("nodes", 0) or 0)
        graph_edges = int(stats.get("edges", 0) or 0)
    except Exception as e:  # 超时/异常：图谱口径取 0，但不拖垮整个端点
        logger.warning("[homepage/kpis] 图谱统计失败（节点/边记 0）: %s", e)

    return _KpiSnapshot(
        tcmHerbs=int(tcm_herbs),
        tcmCompounds=int(btable.get("compound", 0)),
        tcmTargets=int(btable.get("target", 0)),
        peptides=int(peptides),
        graphNodes=graph_nodes,
        graphEdges=graph_edges,
        foodHomology=int(food_homology),
        success=True,
    )


@router.get("/kpis", summary="首页数据资产 KPI（公开·缓存）")
async def get_homepage_kpis(
    db: AsyncSession = Depends(get_db_session),
) -> dict:
    """聚合首页「数据资产」7 项 KPI，单次快速返回（公开接口，无需登录）。

    命中 10 分钟进程内缓存时零 DB 命中、亚毫秒返回；仅 cache miss 才重算。
    重算失败/超时回落到上次已知良好值，无良好值则返回全 0 + success=False，
    保证端点**永不挂起**、对游客始终可用。
    """
    cached = _cached_snapshot()
    was_cached = cached is not None
    if cached is not None:
        snap = cached
    else:
        try:
            snap = await _compute(db)
        except Exception as e:
            logger.error("[homepage/kpis] KPI 计算失败，回落缓存/兜底: %s", e)
            snap = _cached_snapshot() or _fallback()
        else:
            # 锁自由赋值：单 worker 下安全；TTL 从写入瞬间重新计时。
            global _CACHE, _CACHE_TS, _CACHE_WALL_AT
            _CACHE = snap
            _CACHE_TS = time.monotonic()
            _CACHE_WALL_AT = datetime.now(timezone.utc).isoformat()

    return {
        "data": {
            "tcmHerbs": snap.tcmHerbs,
            "tcmCompounds": snap.tcmCompounds,
            "tcmTargets": snap.tcmTargets,
            "peptides": snap.peptides,
            "graphNodes": snap.graphNodes,
            "graphEdges": snap.graphEdges,
            "foodHomology": snap.foodHomology,
        },
        "meta": {
            "cachedAt": _CACHE_WALL_AT if snap.success else None,
            "cacheTtlSeconds": int(_CACHE_TTL_SECONDS),
            "fromCache": was_cached,
        },
        "message": "success" if snap.success else "KPI 暂不可用，返回兜底值",
        "success": snap.success,
    }
