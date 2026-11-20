"""
MCP 服务器管理 API（v3.3）

端点：
- GET    /api/v1/admin/mcp-servers          列表
- POST   /api/v1/admin/mcp-servers          新增配置
- PUT    /api/v1/admin/mcp-servers/{id}    更新配置
- DELETE /api/v1/admin/mcp-servers/{id}    删除配置
- POST   /api/v1/admin/mcp-servers/{id}/test  测试连接并列出工具
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import socket
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.ai.agent.mcp_bridge import McpBridge
from app.services.llm_service import _get_encryption_key
from app.utils.encryption import EncryptionUtils

from ...core.multi_tenant.tenant_security import (
    TenantContext,
    p0_1_isolation_enabled,
    require_tenant,
    resolve_effective_tenant_id,
)
from ...models import User
from ...models.enums import UserRole
from ...models.mcp_server import McpServerConfig
from ..deps import get_current_admin_user, get_db_session

router = APIRouter(prefix="/admin/mcp-servers", tags=["MCP 服务器管理"])

# 系统租户（平台共享桶）。平台共享 MCP 模板（112 条，均 visibility='org'）位于
# tenant_id=1；P0-1 开关 on 时，用户迁往 per-user org 后仍需看到这些平台模板。
SYSTEM_TENANT_ID = 1


def _is_admin(user: User) -> bool:
    """是否为管理员角色（ADMIN 拥有所有权限）。"""
    return getattr(user.role, "value", None) == "ADMIN" or user.role == UserRole.ADMIN


def _assert_owner(cfg: McpServerConfig, user: User) -> None:
    """P0-3：属主或管理员校验，防止越权改/删/测他人 MCP 配置。"""
    if cfg.created_by is not None and cfg.created_by == user.id:
        return
    if _is_admin(user):
        return
    raise HTTPException(status_code=403, detail="无权操作该 MCP 服务器")


# ── SSRF 防护（P0-3）─────────────────────────────────────────────
# 禁止的目标：回环/私网/链路本地/未指定/保留地址（IPv4 + IPv6）。
_PRIVATE_IP_NETWORKS = [
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
    ipaddress.ip_network("ff00::/8"),
]


def _is_forbidden_ip(ip: str) -> bool:
    """判断 IP 是否属于内网/保留/回环/链路本地等禁止访问范围。"""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    for net in _PRIVATE_IP_NETWORKS:
        if addr in net:
            return True
    return (
        addr.is_loopback
        or addr.is_link_local
        or addr.is_unspecified
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_private
    )


# 本平台内置 MCP 端点的路径前缀（github_mcp_router prefix="/mcp/github" 挂载在
# /api/v1 下；mcp_router 通用端点同为 /mcp/*）。test 连接指向"本机自身回环 +
# 该内部路径"时属于平台自调用，而非探测任意内网，予以放行。
_BUILTIN_MCP_PATH_PREFIX = "/api/v1/mcp/"


def _is_builtin_mcp_self_call(url: str) -> bool:
    """判断 URL 是否为"本机回环 + 指向内置 MCP 路由路径"的白名单情形。

    仅当同时满足以下条件才放行（否则仍按内网拦截）：
    - scheme 为 http（内置端点为明文本机回环，https 回环罕见但同样拦截以收紧）
    - host 为本机回环：127.0.0.0/8 任意地址 / ::1 / localhost（含 *.localhost）
    - path 以 /api/v1/mcp/ 开头（平台内置 MCP 端点）
    这样 github 等内置 MCP 服务器（URL=http://127.0.0.1:8000/api/v1/mcp/github）
    可以被 test 走通，而用户仍不能借 test 探测任意内网/本机其他端口服务。
    """
    parsed = urlparse(url)
    if parsed.scheme != "http":
        return False
    path = parsed.path or ""
    if not (path == _BUILTIN_MCP_PATH_PREFIX.rstrip("/")
            or path.startswith(_BUILTIN_MCP_PATH_PREFIX)):
        return False
    host = (parsed.hostname or "").lower()
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


async def _assert_safe_mcp_url(url: Optional[str]) -> None:
    """P0-3：MCP test 前校验 URL——仅允许 http/https，且禁止内网/回环/保留地址。

    例外（安全前提下放行）：指向"本机自身回环 + 内置 MCP 路径 /api/v1/mcp/"的白名单
    组合予以放行，使内置 MCP 服务器（如 github）能被 test；其余 loopback/私网/保留
    地址照旧 400，SSRF 防护不被削弱。
    """
    if not url:
        raise HTTPException(status_code=400, detail="MCP 服务器 URL 不能为空")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(status_code=400, detail="仅支持 http/https 协议的 MCP 服务器 URL")
    host = parsed.hostname
    if not host:
        raise HTTPException(status_code=400, detail="MCP 服务器 URL 缺少主机名")
    host_l = host.lower()
    # 内置端点白名单：本机回环 + /api/v1/mcp/ 路径，放行（bridge 会注入 X-Internal-Token）
    if _is_builtin_mcp_self_call(url):
        return
    if host_l == "localhost" or host_l.endswith(".localhost"):
        raise HTTPException(status_code=400, detail="禁止访问 localhost")
    # IP 字面量直接校验
    if _is_forbidden_ip(host_l):
        raise HTTPException(status_code=400, detail="禁止访问内网/保留地址")
    # 主机名做 DNS 解析后逐地址校验（防止 DNS 重绑定/内网解析）
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        infos = await asyncio.get_running_loop().getaddrinfo(
            host_l, port, type=socket.SOCK_STREAM,
        )
    except Exception:
        raise HTTPException(status_code=400, detail="无法解析 MCP 服务器主机")
    for info in infos:
        ip = info[4][0]
        if _is_forbidden_ip(ip):
            raise HTTPException(status_code=400, detail="禁止访问内网/保留地址")


class McpServerCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=64)
    transport: str = Field("http", pattern="^(http|sse|stdio)$")
    url: Optional[str] = Field(None, max_length=512, description="HTTP/SSE 端点 URL；stdio 可不填")
    command: Optional[str] = Field(None, max_length=512, description="stdio 传输的启动命令（如 npx ...）；http/sse 可不填")
    headers: dict[str, Any] = Field(default_factory=dict)
    auth_token: Optional[str] = Field(None, max_length=2000, description="认证 Token（可选）")
    enabled: bool = True
    allow_tools: list[str] = Field(default_factory=list)
    visibility: str = Field("org", pattern="^(org|private)$")


class McpServerUpdateRequest(BaseModel):
    url: Optional[str] = Field(None, max_length=512)
    command: Optional[str] = Field(None, max_length=512, description="stdio 传输的启动命令")
    headers: Optional[dict[str, Any]] = None
    auth_token: Optional[str] = Field(None, max_length=2000)
    enabled: Optional[bool] = None
    allow_tools: Optional[list[str]] = None
    visibility: Optional[str] = Field(None, pattern="^(org|private)$")


def _encrypt_token(token: str) -> str | None:
    if not token:
        return None
    import base64
    key = _get_encryption_key()
    encrypted = EncryptionUtils.encrypt(token.encode("utf-8"), key)
    # 存储为 {v: base64密文, n: base64 nonce}
    return json.dumps({
        "v": base64.b64encode(encrypted[0]).decode("ascii"),
        "n": base64.b64encode(encrypted[1]).decode("ascii"),
    })


@router.get("", summary="MCP 服务器列表")
async def list_mcp_servers(
    q: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    # 可见性基础条件（P2-3：本人私有 + 组织共享）
    vis_cond = or_(
        McpServerConfig.visibility == "org",
        McpServerConfig.created_by == user.id,
    )
    if p0_1_isolation_enabled():
        # P0-1 系统桶适配：并入平台共享模板（tenant_id==1 且 visibility=='org'）
        base = or_(
            and_(McpServerConfig.tenant_id == tenant_id, vis_cond),
            and_(
                McpServerConfig.tenant_id == SYSTEM_TENANT_ID,
                McpServerConfig.visibility == "org",
            ),
        )
    else:
        base = and_(McpServerConfig.tenant_id == tenant_id, vis_cond)
    # 搜索过滤（可选）：按 name / url 子串
    conds = [base]
    if q:
        like = f"%{q.strip()}%"
        conds.append(or_(
            McpServerConfig.name.ilike(like),
            McpServerConfig.url.ilike(like),
        ))
    total = (await db.execute(
        select(func.count()).select_from(McpServerConfig).where(*conds)
    )).scalar_one()
    # 分页（默认 page_size 上限 200，兼顾"未传参=取全量"的旧前端行为）
    page = max(1, page)
    page_size = min(max(1, page_size), 200)
    rows = (await db.execute(
        select(McpServerConfig).where(*conds)
        .order_by(McpServerConfig.id)
        .offset((page - 1) * page_size)
        .limit(page_size)
    )).scalars().all()
    items = []
    for r in rows:
        d = r.to_dict()
        # P2-3：非属主剥离敏感 headers（保留 has_headers 标记，前端形状一致）
        is_owner = r.created_by is not None and r.created_by == user.id
        if not is_owner:
            d["headers"] = {}
            d["has_headers"] = bool(r.headers)
        else:
            d["has_headers"] = bool(r.headers)
        items.append(d)
    return {"success": True, "total": total, "page": page, "page_size": page_size, "items": items}


@router.post("", summary="新增 MCP 服务器")
async def create_mcp_server(
    req: McpServerCreateRequest,
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    # 同名去重
    exists = (await db.execute(
        select(McpServerConfig).where(
            McpServerConfig.tenant_id == tenant_id, McpServerConfig.name == req.name,
        )
    )).scalar_one_or_none()
    if exists is not None:
        raise HTTPException(status_code=400, detail="同名 MCP 服务器已存在")
    cfg = McpServerConfig(
        tenant_id=tenant_id,
        name=req.name,
        transport=req.transport,
        url=req.url,
        command=(req.command or None) if req.transport == "stdio" else None,
        headers=req.headers or {},
        auth_token_encrypted=_encrypt_token(req.auth_token or ""),
        enabled=req.enabled,
        allow_tools=req.allow_tools or [],
        visibility=req.visibility,
        created_by=user.id,
    )
    db.add(cfg)
    await db.commit()
    await db.refresh(cfg)
    return {"success": True, "data": cfg.to_dict()}


@router.put("/{server_id}", summary="更新 MCP 服务器")
async def update_mcp_server(
    server_id: int,
    req: McpServerUpdateRequest,
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    cfg = (await db.execute(
        select(McpServerConfig).where(
            McpServerConfig.id == server_id, McpServerConfig.tenant_id == tenant_id,
        )
    )).scalar_one_or_none()
    if cfg is None:
        raise HTTPException(status_code=404, detail="MCP 服务器不存在")
    # P0-3：属主或管理员校验，防止越权修改他人配置
    _assert_owner(cfg, user)
    if req.url is not None:
        cfg.url = req.url
    if req.command is not None:
        cfg.command = req.command or None
    if req.headers is not None:
        cfg.headers = req.headers
    if req.auth_token is not None:
        cfg.auth_token_encrypted = _encrypt_token(req.auth_token)
    if req.enabled is not None:
        cfg.enabled = req.enabled
    if req.allow_tools is not None:
        cfg.allow_tools = req.allow_tools
    if req.visibility is not None:
        cfg.visibility = req.visibility
    await db.commit()
    await db.refresh(cfg)
    return {"success": True, "data": cfg.to_dict()}


@router.delete("/{server_id}", summary="删除 MCP 服务器")
async def delete_mcp_server(
    server_id: int,
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    cfg = (await db.execute(
        select(McpServerConfig).where(
            McpServerConfig.id == server_id, McpServerConfig.tenant_id == tenant_id,
        )
    )).scalar_one_or_none()
    if cfg is None:
        raise HTTPException(status_code=404, detail="MCP 服务器不存在")
    # P0-3：属主或管理员校验，防止越权删除他人配置
    _assert_owner(cfg, user)
    await db.delete(cfg)
    await db.commit()
    return {"success": True}


@router.post("/{server_id}/test", summary="测试连接并列出工具")
async def test_mcp_server(
    server_id: int,
    tenant: TenantContext = Depends(require_tenant),
    user: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db_session),
):
    tenant_id = resolve_effective_tenant_id(user)
    cfg = (await db.execute(
        select(McpServerConfig).where(
            McpServerConfig.id == server_id, McpServerConfig.tenant_id == tenant_id,
        )
    )).scalar_one_or_none()
    if cfg is None:
        raise HTTPException(status_code=404, detail="MCP 服务器不存在")
    # P0-3：属主或管理员校验 + SSRF 防护（防止探测内网/篡改他人配置）。
    # stdio 传输无 URL（本地进程），无 SSRF 面；仅 http/sse 配置校验 URL。
    _assert_owner(cfg, user)
    if cfg.url:
        await _assert_safe_mcp_url(cfg.url)
    bridge = McpBridge()
    try:
        tools = await bridge._list_tools_remote(cfg)
    except HTTPException:
        raise
    except Exception as e:
        # 带上异常类型名，避免 str(e) 为空时前端只看到"连接失败："
        raise HTTPException(status_code=502, detail=f"连接失败：[{type(e).__name__}] {str(e)[:300]}")
    return {"success": True, "tool_count": len(tools), "tools": [t["name"] for t in tools]}
