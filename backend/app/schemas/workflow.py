"""RMFOOD 工作流相关 Pydantic 模式

P3-3 说明（死代码）：本模块定义的 ``WorkflowCreate/WorkflowUpdate/WorkflowResponse/
WorkflowTask*`` 目前**未被** ``app/api/workflows.py`` 使用（该路由直接返回 dict），
仅由 ``app/schemas/__init__.py`` 重导出为包级公共 API。
保留本文件：删除会破坏 ``app.schemas`` 包的重导出；后续若接入路由（如创建/更新
工作流的请求校验），应优先在此模块补全字段并让路由使用，而不是继续返回裸 dict。
"""
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class WorkflowBase(BaseModel):
    """工作流基础模式"""
    name: str = Field(..., min_length=1, max_length=200)
    workflow_type: str = Field(..., min_length=1, max_length=50)
    description: Optional[str] = None
    config: Optional[dict] = None


class WorkflowCreate(WorkflowBase):
    """工作流创建"""
    pass


class WorkflowUpdate(BaseModel):
    """工作流更新"""
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    config: Optional[dict] = None


class WorkflowResponse(WorkflowBase):
    """工作流响应"""
    id: int
    status: str
    result: Optional[dict] = None
    error_message: Optional[str] = None
    created_by: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class WorkflowTaskBase(BaseModel):
    """工作流任务基础模式"""
    step_order: int = Field(..., ge=1)
    name: str = Field(..., min_length=1, max_length=200)
    task_type: str = Field(..., min_length=1, max_length=50)
    input_data: Optional[dict] = None


class WorkflowTaskCreate(WorkflowTaskBase):
    """工作流任务创建"""
    workflow_id: int


class WorkflowTaskResponse(WorkflowTaskBase):
    """工作流任务响应"""
    id: int
    workflow_id: int
    status: str
    output_data: Optional[dict] = None
    error_message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    duration_ms: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}
