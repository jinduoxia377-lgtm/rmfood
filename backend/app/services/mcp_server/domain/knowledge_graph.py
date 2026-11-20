"""知识图谱领域查询内核（KGNode/KGEdge）

消除 search_knowledge_graph 在 HTTP(handlers.py) 与 stdio(tools_p1.py) 的查询逻辑双实现。
HTTP 版原本 import 了不存在的 KnowledgeGraphNode（会 ImportError）——本内核以 stdio
正确版为蓝本（正确模型 KGNode/KGEdge + 节点/边查询）。两形态 adapter 共用。
"""
from __future__ import annotations

from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.knowledge_graph import KGEdge, KGNode


async def search_nodes_with_edges(
    db: AsyncSession,
    *,
    query: str,
    node_type: Optional[str] = None,
    limit: int = 20,
) -> list[dict]:
    """按节点标签(+可选类型)查实体，并带出其关系边。

    返回 [{id, node_type, node_label, properties, source_system, edges:[...]}]。
    KGNode/KGEdge 为全局表（无租户字段），不做租户过滤。
    """
    q = (query or "").strip()
    node_stmt = select(KGNode).where(KGNode.node_label.ilike(f"%{q}%"))
    if node_type:
        node_stmt = node_stmt.where(KGNode.node_type == node_type)
    node_stmt = node_stmt.limit(limit)
    nodes = (await db.execute(node_stmt)).scalars().all()
    if not nodes:
        return []

    node_ids = [n.id for n in nodes]
    edge_stmt = select(KGEdge).where(or_(
        KGEdge.source_id.in_(node_ids),
        KGEdge.target_id.in_(node_ids),
    )).limit(limit * 5)
    edges = (await db.execute(edge_stmt)).scalars().all()

    # 节点 id -> label 映射（含边端点涉及的额外节点）
    involved_ids = set(node_ids)
    for e in edges:
        involved_ids.add(e.source_id)
        involved_ids.add(e.target_id)
    id2label: dict[int, str] = {n.id: n.node_label for n in nodes}
    if len(involved_ids) > len(node_ids):
        extra = (await db.execute(
            select(KGNode).where(KGNode.id.in_(list(involved_ids - set(node_ids))))
        )).scalars().all()
        for n in extra:
            id2label[n.id] = n.node_label

    edges_out = [
        {
            "source": id2label.get(e.source_id, str(e.source_id)),
            "target": id2label.get(e.target_id, str(e.target_id)),
            "type": e.edge_type,
            "strength": e.strength,
        }
        for e in edges
    ]
    return [
        {
            "id": n.id,
            "node_type": n.node_type,
            "node_label": n.node_label,
            "properties": n.properties or {},
            "source_system": n.source,
            "edges": [
                e for e in edges_out
                if e["source"] == n.node_label or e["target"] == n.node_label
            ][:5],
        }
        for n in nodes
    ]
