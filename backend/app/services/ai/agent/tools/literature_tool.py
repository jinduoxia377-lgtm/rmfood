"""
文献检索工具

基于 RAG 知识库进行学术文献检索。
"""
from __future__ import annotations

import logging
import time

from . import BaseAgentTool, ToolResult, register_tool

logger = logging.getLogger(__name__)


def _get_rag_service():
    """惰性获取 RAGService 代理。

    顶层 import 会把 rag 包（chromadb / jieba 等）拉进启动链，因此下沉到
    首次真正执行工具时再导入；rag_service 本身是惰性代理，不会构造实例。
    """
    from app.services.ai.rag.rag_service import rag_service

    return rag_service


def _get_display_name(source: str) -> str:
    """惰性获取来源展示名（避免导入期加载 rag 包）。"""
    from app.services.ai.rag.source_display import get_display_name

    return get_display_name(source)


@register_tool
class LiteratureSearchTool(BaseAgentTool):
    """检索药食同源相关学术文献"""

    @property
    def name(self) -> str:
        return "literature_search"

    @property
    def description(self) -> str:
        return (
            "从药食同源知识库中检索与查询相关的学术文献和研究报告。"
            "返回文献标题、来源、相关度和摘要片段。"
        )

    @property
    def parameters(self) -> dict:
        return {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "检索查询语句",
                },
                "top_k": {
                    "type": "integer",
                    "description": "返回结果数量",
                    "default": 5,
                },
                "source_filter": {
                    "type": "string",
                    "description": "限制特定来源（如 'TCMSP', '文献'）",
                },
            },
            "required": ["query"],
        }

    async def execute(self, params: dict, context: dict) -> ToolResult:
        start = time.time()
        try:
            query: str = params["query"]
            top_k: int = params.get("top_k", 5)
            # P0-4：user.id 为 int，向量库 metadata["user_id"] 存储为 str，
            # 需转 str 才能正确匹配租户（否则 only 种子可见）。
            _raw_uid = context.get("user_id")
            user_id: str = str(_raw_uid) if _raw_uid else None

            result = await _get_rag_service().augment_query(query, top_k=top_k, user_id=user_id)

            items = [
                {
                    "content": c.chunk.content[:300],
                    "source": c.chunk.metadata.get("source", "unknown"),
                    "display_name": _get_display_name(c.chunk.metadata.get("source", "unknown")),
                    "score": round(c.score, 4),
                    "section": c.chunk.metadata.get("section", ""),
                }
                for c in result.chunks
            ]

            elapsed = (time.time() - start) * 1000
            return ToolResult(
                tool_name=self.name,
                success=True,
                data={
                    "items": items,
                    "total_found": len(items),
                    "query": query,
                },
                latency_ms=elapsed,
            )
        except Exception as e:
            logger.warning("Literature search error: %s", e, exc_info=True)
            return ToolResult(
                tool_name=self.name,
                success=False,
                error=str(e),
            )
