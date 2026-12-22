"""
RAG 检索工具

包装 RAGService，为 Agent 提供知识检索能力。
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
class RAGRetrievalTool(BaseAgentTool):
    """检索知识库中的相关片段，用于回答配方/法规/原料相关问题"""

    @property
    def name(self) -> str:
        return "rag_retrieve"

    @property
    def description(self) -> str:
        return (
            "从药食同源知识库中检索与查询相关的文档片段。"
            "适用场景：查询药材功效、法规标准、原料信息、配方设计依据。"
            "返回包含来源、相关度和文本片段的检索结果。"
        )

    @property
    def parameters(self) -> dict:
        return {
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "检索查询语句，应具体明确",
                },
                "top_k": {
                    "type": "integer",
                    "description": "返回结果数量，默认5",
                    "default": 5,
                },
                "source_filter": {
                    "type": "string",
                    "description": "可选，限制特定文档来源（如 'TCMSP' 或 'DFBP'）",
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

            chunks = [
                {
                    "content": c.chunk.content,
                    "source": c.chunk.metadata.get("source", "unknown"),
                    "display_name": _get_display_name(c.chunk.metadata.get("source", "unknown")),
                    "score": round(c.score, 4),
                    "section": c.chunk.metadata.get("section", ""),
                }
                for c in result.chunks
            ]

            elapsed = (time.time() - start) * 1000
            logger.info(
                "RAG tool: query=%r top_k=%d results=%d latency=%dms",
                query[:50], top_k, len(chunks), elapsed,
            )
            return ToolResult(
                tool_name=self.name,
                success=True,
                data={
                    "chunks": chunks,
                    "augmented_prompt": result.augmented_prompt,
                    "total_chunks_indexed": result.total_chunks,
                },
                latency_ms=elapsed,
            )
        except Exception as e:
            elapsed = (time.time() - start) * 1000
            logger.warning("RAG tool error: %s", e, exc_info=True)
            return ToolResult(
                tool_name=self.name,
                success=False,
                error=str(e),
                latency_ms=elapsed,
            )


@register_tool
class RAGStatsTool(BaseAgentTool):
    """查询知识库统计信息"""

    @property
    def name(self) -> str:
        return "rag_stats"

    @property
    def description(self) -> str:
        return "查询知识库的统计信息，包括文档数量、分块数量和来源列表。"

    @property
    def parameters(self) -> dict:
        return {"type": "object", "properties": {}}

    async def execute(self, params: dict, context: dict) -> ToolResult:
        try:
            # P0-4：按当前租户统计（自己的 + system 种子），避免泄露其他租户文档名。
            _raw_uid = context.get("user_id")
            user_id = str(_raw_uid) if _raw_uid else None
            stats = _get_rag_service().get_stats(user_id=user_id)
            return ToolResult(
                tool_name=self.name,
                success=True,
                data=stats,
            )
        except Exception as e:
            return ToolResult(
                tool_name=self.name,
                success=False,
                error=str(e),
            )
