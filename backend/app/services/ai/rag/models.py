"""RAG 数据模型"""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class DocumentChunk(BaseModel):
    """文档分块"""
    id: str
    content: str
    metadata: dict = Field(default_factory=dict)
    embedding: Optional[list[float]] = None
    display_name: str = ""


class ChunkResult(BaseModel):
    """检索结果"""
    chunk: DocumentChunk
    score: float
    display_name: str = ""


class RAGQueryResult(BaseModel):
    """RAG 查询结果"""
    chunks: list[ChunkResult]
    augmented_prompt: str
    total_chunks: int


class DocumentInfo(BaseModel):
    """文档信息"""
    id: str
    filename: str
    content_type: str
    chunk_count: int
    created_at: datetime
    file_size: int
