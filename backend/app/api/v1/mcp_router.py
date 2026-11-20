"""
MCP API 路由

端点：
- GET  /api/v1/mcp/tools          — 工具列表（JSON Schema）
- GET  /api/v1/mcp/tools/{name}   — 单个工具定义
- POST /api/v1/mcp/call           — 调用工具
- GET  /api/v1/mcp/health         — 健康检查
"""
import logging
import os

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.core.database.session import get_db
from app.services.mcp_server import (
    MCP_TOOL_REGISTRY,
    get_tool_metadata,
    list_all_tool_names,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/mcp", tags=["MCP Server"])


@router.get("/health", summary="MCP 服务健康检查")
async def health_check() -> dict:
    return {
        "status": "healthy",
        "server": "rmfood-mcp",
        "tool_count": len(MCP_TOOL_REGISTRY),
        "endpoints": [
            {"method": "GET", "path": "/api/v1/mcp/tools", "description": "工具列表"},
            {"method": "GET", "path": "/api/v1/mcp/tools/{name}", "description": "单个工具定义"},
            {"method": "POST", "path": "/api/v1/mcp/call", "description": "调用工具"},
        ],
    }


@router.get("/tools", summary="MCP 工具列表")
async def list_mcp_tools() -> dict:
    """返回所有 MCP 工具的 JSON Schema 定义"""
    return {
        "status": "ok",
        "server": "rmfood-mcp",
        "version": "1.0.0",
        "tool_count": len(MCP_TOOL_REGISTRY),
        "tools": MCP_TOOL_REGISTRY,
    }


@router.get("/tools/{tool_name}", summary="获取单个工具定义")
async def get_mcp_tool(tool_name: str) -> dict:
    tool = get_tool_metadata(tool_name)
    if tool is None:
        return {
            "status": "error",
            "error": f"Tool '{tool_name}' not found",
            "available_tools": list_all_tool_names(),
        }
    return {"status": "ok", "tool": tool}


# ── 通用工具调用入口 ──
class MCPToolCall(BaseModel):
    tool_name: str
    arguments: dict = {}


def _check_auth(request: Request) -> bool:
    """校验请求来源：内部服务令牌（X-Internal-Token）或用户 JWT。

    对齐 github_mcp_router._check_auth：
    - 内部令牌：INTERNAL_API_TOKEN 环境变量（内部服务/bridge 调用时携带）
    - 用户 JWT：Authorization: Bearer <token>（登录用户可直接调用）
    两者都不满足时返回 False。
    """
    internal_token = os.getenv("INTERNAL_API_TOKEN", "").strip()
    header_token = request.headers.get("x-internal-token", "").strip()
    if internal_token and header_token == internal_token:
        return True
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
        try:
            from app.utils.auth import decode_token

            payload = decode_token(token)
            if payload and payload.get("sub"):
                return True
        except Exception:
            return False
    return False


@router.post("/call", summary="调用 MCP 工具")
async def call_mcp_tool(call: MCPToolCall, request: Request, db=Depends(get_db)) -> dict:
    """通用 MCP 工具调用入口。按 tool_name 路由到 handle_tool_call。

    鉴权对齐 github_mcp_router：需 X-Internal-Token 或 Bearer JWT。
    """
    if not _check_auth(request):
        return {"status": "error", "error": "Unauthorized", "result": None}

    from app.services.mcp_server.handlers import handle_tool_call

    try:
        result = await handle_tool_call(db, call.tool_name, call.arguments)
        return {"status": "ok", "tool": call.tool_name, "result": result}
    except KeyError:
        return {
            "status": "error",
            "tool": call.tool_name,
            "result": None,
            "error": f"Unknown tool: {call.tool_name}",
        }
    except Exception as e:  # noqa: BLE001 - 任何查询异常降级为 error，不崩
        logger.exception("MCP tool call failed: %s", call.tool_name)
        return {
            "status": "error",
            "tool": call.tool_name,
            "result": None,
            "error": str(e),
        }
