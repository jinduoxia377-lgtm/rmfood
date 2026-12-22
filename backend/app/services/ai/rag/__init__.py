"""RAG 检索增强生成服务模块

提供基于 ChromaDB 的文档知识库问答功能：
- 文档解析与分块（PDF/TXT/CSV/MD）
- 向量化存储（ChromaDB）
- 语义检索（余弦相似度）
- Prompt 增强（检索结果注入）
"""

from .rag_service import RAGService, get_rag_service, rag_service

# 注意：这里导出的 rag_service 是模块级惰性代理（_LazyRAGServiceProxy），
# 导入本身不会构造 RAGService（否则会阻塞 app.main 的导入链）。
# 首次属性访问才通过 get_rag_service() 构造真实单例；需要显式获取实例时
# 请调用 get_rag_service()。
__all__ = ["RAGService", "get_rag_service", "rag_service"]
