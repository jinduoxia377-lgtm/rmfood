"""
MCP 客户端桥（v3.3）

职责：
- 连接外部 MCP 服务器（HTTP JSON-RPC，首版只支持 HTTP 远程服务器）
- tools/list → 转换为 OpenAI function-calling schema，注册进 orchestrator 工具注册表
- 工具调用转发 tools/call，结果截断并做输出安全检查
- 进程内 schema 缓存（TTL=60s），懒加载 + 执行前按 Bot 绑定的服务器增量注册

命名空间：mcp_<server>__<tool>，避免与内置工具冲突。
安全：服务器需租户可见且 enabled；工具白名单（allow_tools）；参数/结果校验。
"""
from __future__ import annotations

import asyncio
import base64
import json
import logging
import time
from typing import Optional

import httpx
from sqlalchemy import select

from app.services.llm_service import _get_encryption_key
from app.utils.encryption import EncryptionUtils

from ....models.mcp_server import McpServerConfig
from .tools import BaseAgentTool, ToolResult, get_tool_registry

logger = logging.getLogger(__name__)


def _env_timeout(name: str, default: float) -> float:
    """从环境变量读取超时秒数，未设/非法/非正则回退默认值。"""
    import os
    raw = os.environ.get(name)
    if not raw:
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    return value if value > 0 else default


# schema 缓存 TTL（秒）
SCHEMA_CACHE_TTL = 60.0
# 调用结果截断长度
MCP_RESULT_LIMIT = 2000
# 请求超时（常规调用：tools/call 等）
MCP_TIMEOUT = _env_timeout("MCP_TIMEOUT", 30.0)
# stdio 冷启动超时：npx/uvx 型 MCP 服务器首次运行需下载+安装包，远超常规超时。
# 仅用于 initialize 握手与首次 tools/list；后续 tools/call 用常规 MCP_TIMEOUT。
# 可经环境变量 MCP_COLDSTART_TIMEOUT 覆盖（秒）。
MCP_COLDSTART_TIMEOUT = _env_timeout("MCP_COLDSTART_TIMEOUT", 180.0)

_PROTOCOL_VERSION = "2024-11-05"


def _strip_outer_quotes(token: str) -> str:
    """剥掉 shlex posix=False 残留在 token 两端的一层匹配包裹引号。

    posix=False 会把引号字符原样保留在 token 内（如 '"a b"'），需还原为 'a b'。
    只在首尾为同种引号且长度>=2 时剥一层，避免误伤中间带引号的 token。
    """
    if len(token) >= 2 and token[0] == token[-1] and token[0] in ('"', "'"):
        return token[1:-1]
    return token


def _split_stdio_command(command: str) -> list[str]:
    """将用户配置的 stdio 启动命令解析为参数列表（Windows 感知）。

    - 非 Windows：沿用 shlex 默认 posix 模式，行为与历史一致。
    - Windows：posix 模式会把反斜杠路径当转义符吃掉
      （D:\\RMFOODFP\\python.exe → D:RMFOODFPpython.exe，导致 WinError 2），
      故改用 posix=False 保留反斜杠，再剥掉残留在 token 两端的包裹引号，
      使 'python.exe "C:\\path with space\\x.py"' 能正确分成含空格的单个参数。
    """
    import os
    import shlex
    if os.name == "nt":
        return [_strip_outer_quotes(t) for t in shlex.split(command, posix=False)]
    return shlex.split(command)


def _resolve_stdio_executable(cmd_parts: list[str]) -> list[str]:
    """将 stdio 命令的可执行文件解析为全路径（Windows PATHEXT 感知）。

    症结1修复：Windows 上 npx/uvx 实际是 npx.cmd 等，asyncio.create_subprocess_exec
    底层走 CreateProcess，不搜索 PATHEXT，传裸 'npx' 会 FileNotFoundError [WinError 2]
    （只有真实存在的 npx.exe 才会被直接找到，但 npm 只装了 npx.cmd）。
    shutil.which 尊重 PATHEXT，能解析 npx → C:\\...\\npx.cmd 全路径。

    - 仅在 os.name=='nt' 生效；POSIX 下 create_subprocess_exec 已通过 execvp 搜索 PATH，
      保持原样以免改变现有已工作行为。
    - 已是全路径/含目录的命令（如 D:/.../python.exe script.py）：which 原样返回，无影响。
    - which 未命中（命令确实不存在）：保持原样，交由后续启动抛出原始错误，便于诊断。
    - 不改动分词（_split_stdio_command 已处理），仅替换首元素为解析后的全路径。
    """
    import os
    import shutil
    if os.name != "nt" or not cmd_parts:
        return cmd_parts
    resolved = shutil.which(cmd_parts[0])
    if not resolved:
        return cmd_parts
    return [resolved] + list(cmd_parts[1:])


async def _spawn_stdio_process(cmd_parts: list[str], env: dict):
    """启动 stdio 子进程（Windows 批处理兜底）。

    优先用 _resolve_stdio_executable 解析出的全路径直接执行——已验证 Windows 上
    npx.cmd 全路径可被 asyncio.create_subprocess_exec 直接拉起。若个别环境仍拒绝
    直接执行批处理（CreateProcess 文档上不直接跑 .cmd/.bat），回退到 cmd.exe /c
    包装，避免 WinError 2。uvx（.exe）走直连分支，不受影响。
    """
    import os
    exec_parts = _resolve_stdio_executable(cmd_parts)
    try:
        return await asyncio.create_subprocess_exec(
            *exec_parts,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
    except (FileNotFoundError, NotADirectoryError):
        first = (exec_parts[0] or "").lower()
        if os.name == "nt" and first.endswith((".cmd", ".bat")):
            comspec = os.environ.get("COMSPEC", "cmd.exe")
            return await asyncio.create_subprocess_exec(
                comspec, "/c", *exec_parts,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env=env,
            )
        raise


async def _stdio_call(proc, method: str, params: dict, timeout: float = MCP_TIMEOUT) -> dict:
    """向 stdio 子进程写入一行 JSON 请求并读取一行响应。

    模块级函数（无 self 状态），供 loop 无关的 _stdio_session 在 Proactor 线程里调用。
    """
    payload = {
        "jsonrpc": "2.0",
        "id": int(time.time() * 1000) % 1000000,
        "method": method,
        "params": params,
    }
    if proc.stdin is None or proc.stdout is None:
        raise RuntimeError("MCP stdio 子进程管道不可用")
    proc.stdin.write((json.dumps(payload) + "\n").encode("utf-8"))
    await proc.stdin.drain()
    line = await asyncio.wait_for(proc.stdout.readline(), timeout=timeout)
    if not line:
        raise RuntimeError("MCP stdio 子进程无响应输出")
    try:
        resp = json.loads(line.decode("utf-8"))
    except json.JSONDecodeError as e:
        raise RuntimeError(f"MCP stdio 响应解析失败: {line[:200]!r}") from e
    if "error" in resp:
        raise RuntimeError(str(resp.get("error", {})))
    return resp.get("result") or {}


async def _stdio_session(cmd_parts: list[str], env: dict, method: str, params: dict) -> dict:
    """执行一次完整 stdio 会话：spawn 子进程 + initialize 握手 + 目标方法调用 + 回收。

    这是 loop 无关的纯协程：内部只做 create_subprocess_exec 与管道 await，可在任何
    Windows 上支持子进程的事件循环（ProactorEventLoop）里运行。进程生命周期在本协程内
    闭环（finally kill + wait），确保派发它的线程/loop 退出前子进程已被回收，不泄漏。
    """
    proc = await _spawn_stdio_process(cmd_parts, env)
    try:
        # 1. initialize 握手 —— stdio 冷启动阶段（npx/uvx 可能正在下载+安装包），
        #    用更长的 MCP_COLDSTART_TIMEOUT，避免首次冷启动 readline 超时。
        _ = await _stdio_call(
            proc, "initialize",
            {"protocolVersion": _PROTOCOL_VERSION, "capabilities": {}, "clientInfo": {"name": "rmfood", "version": "1.0"}},
            timeout=MCP_COLDSTART_TIMEOUT,
        )
        # 2. 实际方法调用：首次 tools/list 仍处冷启动窗口（紧随 initialize，进程刚起来），
        #    同样用冷启动超时；tools/call 等常规调用（进程已就绪、包已缓存）用 MCP_TIMEOUT。
        call_timeout = MCP_COLDSTART_TIMEOUT if method == "tools/list" else MCP_TIMEOUT
        return await _stdio_call(proc, method, params, timeout=call_timeout)
    except Exception as e:
        # 尝试读取 stderr 诊断信息，并附带进异常，便于上层 502 透出真实失败原因
        # （否则子进程启动失败等场景 str(e) 可能为空，调用方只看到"连接失败："）。
        # 注意：冷启动超时等场景子进程可能仍在运行（如 npx 还在下载安装），此时
        # stderr 管道未关闭，裸 await read() 会永久阻塞、导致上层 test 永不返回。
        # 故给 stderr 读取加短超时；读不到诊断就放弃，finally 会 kill 进程回收资源。
        stderr_tail = b""
        try:
            stderr_tail = (await asyncio.wait_for(proc.stderr.read(), timeout=5.0))[-300:]
            if stderr_tail:
                logger.warning(f"[MCP] stdio 子进程 stderr: {stderr_tail.decode(errors='replace')}")
        except Exception:
            pass
        stderr_text = stderr_tail.decode(errors="replace").strip()
        if stderr_text:
            raise RuntimeError(f"{e} | stderr: {stderr_text}") from e
        # 无 stderr 时至少带上异常类型名，避免空消息
        if not str(e).strip():
            raise RuntimeError(f"{type(e).__name__}（stdio 子进程无 stderr 输出）") from e
        raise
    finally:
        if proc.returncode is None:
            proc.kill()
        try:
            await proc.wait()
        except Exception:
            pass


def _run_stdio_session_on_proactor_thread(session):
    """在独立线程里跑 stdio 会话（Windows 下 asyncio.run 自建 Proactor loop 支持子进程），
    主 loop 用标准 run_in_executor 桥接，非阻塞等待结果。

    为什么需要：Windows 上 SelectorEventLoop 不支持子进程（NotImplementedError），而
    主后端 :8000 可能正是 Selector。为不修改全局事件循环策略（避免影响 asyncpg/psycopg
    等 DB 驱动），把会话丢到独立线程执行。

    为何用 run_in_executor + 线程内 asyncio.run，而不是手搓 Proactor 线程 + wrap_future：
    早期实现用 run_coroutine_threadsafe(session, proactor_loop) + asyncio.wrap_future 在
    「主 Selector loop ↔ 专职 Proactor 线程 loop」之间桥接，对**长驻 stdio 服务器**（如
    cn-food-mcp）会永久挂死——wrap_future 跨两个不同类型 loop 的 done-callback 调度不可靠，
    会话虽早已跑完但 future 永不 resolve 回主 loop，导致上层 test 永不返回并泄漏子进程。
    改用标准 run_in_executor：会话包成同步函数 sync_session()，内部 asyncio.run(session)
    （Windows 上 asyncio.run 默认建 ProactorEventLoop，天然支持子进程；跑完协程即返回结果，
    且每个任务一个全新、干净的 loop），由 run_in_executor 负责把结果正确送回主 loop——这是
    标准库跨线程 future 桥接，不会挂。

    进程生命周期：会话协程内部 finally 已 kill+wait 子进程，sync_session 返回前必回收，
    长驻服务器（cn-food-mcp）同样被干净 terminate，不泄漏进程。主 loop 全程 await，不阻塞。
    """
    def _sync_session() -> dict:
        return asyncio.run(session)

    return _sync_session


class McpAgentTool(BaseAgentTool):
    """包装外部 MCP 工具为 orchestrator 可调用的工具"""

    def __init__(self, server_name: str, tool_name: str, description: str, parameters: dict):
        self._server_name = server_name
        self._tool_name = tool_name
        self._description = description
        self._parameters = parameters

    @property
    def name(self) -> str:
        return f"mcp_{self._server_name}__{self._tool_name}"

    @property
    def description(self) -> str:
        return f"[MCP:{self._server_name}] {self._description}"

    @property
    def parameters(self) -> dict:
        return self._parameters or {"type": "object", "properties": {}}

    async def execute(self, params: dict, context: dict) -> ToolResult:
        start = time.time()
        try:
            result_text = await get_mcp_bridge().call_tool(self._server_name, self._tool_name, params)
            return ToolResult(
                tool_name=self.name,
                success=True,
                data={"result": result_text},
                latency_ms=(time.time() - start) * 1000,
            )
        except Exception as e:
            logger.warning(f"[MCP] {self.name} 调用失败: {e}")
            return ToolResult(
                tool_name=self.name,
                success=False,
                error=str(e)[:300],
                latency_ms=(time.time() - start) * 1000,
            )


class McpBridge:
    """MCP 客户端桥（单例）"""

    def __init__(self) -> None:
        self._schema_cache: dict[str, tuple[float, list[dict]]] = {}
        self._server_configs: dict[str, McpServerConfig] = {}
        self._config_loaded_at: dict[str, float] = {}

    # ── 配置加载 ──
    async def _load_server(self, db, tenant_id: int, server_name: str) -> Optional[McpServerConfig]:
        """加载服务器配置（带 TTL 缓存，避免每次查询 DB）。"""
        now = time.time()
        cfg = self._server_configs.get(server_name)
        if cfg is not None and self._config_loaded_at.get(server_name, 0) + SCHEMA_CACHE_TTL > now:
            return cfg
        row = (await db.execute(
            select(McpServerConfig).where(
                McpServerConfig.name == server_name,
                McpServerConfig.tenant_id == tenant_id,
                McpServerConfig.enabled.is_(True),
            )
        )).scalar_one_or_none()
        if row is None:
            return None
        self._server_configs[server_name] = row
        self._config_loaded_at[server_name] = now
        return row

    # ── 工具 schema 拉取与注册 ──
    async def ensure_registered(
        self, db, tenant_id: int, allowed_tools: list[str],
    ) -> None:
        """根据 allowed_tools 中的 mcp:<server> 标记，拉取并注册外部工具。

        在 orchestrator 构造 tools_schema **之前**调用，确保本次执行可见（M2）。
        """
        servers = [t[len("mcp:"):] for t in (allowed_tools or []) if t.startswith("mcp:")]
        if not servers:
            return
        for server in servers:
            cfg = await self._load_server(db, tenant_id, server)
            if cfg is None:
                logger.warning(f"[MCP] 服务器未配置或未启用: {server}")
                continue
            tools = await self._list_tools_with_cache(cfg)
            for t in tools:
                tool_name = t.get("name", "")
                if not tool_name:
                    continue
                # 白名单过滤
                allow = cfg.allow_tools or []
                if allow and tool_name not in allow:
                    continue
                registered_name = f"mcp_{server}__{tool_name}"
                if get_tool_registry().get(registered_name) is None:
                    get_tool_registry().register(McpAgentTool(
                        server_name=server,
                        tool_name=tool_name,
                        description=t.get("description", ""),
                        parameters=t.get("inputSchema") or {"type": "object", "properties": {}},
                    ))

    async def _list_tools_with_cache(self, cfg: McpServerConfig) -> list[dict]:
        now = time.time()
        cached = self._schema_cache.get(cfg.name)
        if cached is not None and cached[0] + SCHEMA_CACHE_TTL > now:
            return cached[1]
        tools = await self._list_tools_remote(cfg)
        self._schema_cache[cfg.name] = (now, tools)
        return tools

    async def _list_tools_remote(self, cfg: McpServerConfig) -> list[dict]:
        """调用 MCP tools/list。"""
        result = await self._rpc(cfg, "tools/list", {})
        tools = []
        for t in (result.get("tools") or []):
            tools.append({
                "name": t.get("name", ""),
                "description": t.get("description", ""),
                "inputSchema": t.get("inputSchema") or {"type": "object", "properties": {}},
            })
        return tools

    async def call_tool(self, server_name: str, tool_name: str, args: dict) -> str:
        """调用 MCP 工具，返回文本结果。"""
        cfg = self._server_configs.get(server_name)
        if cfg is None:
            raise RuntimeError(f"MCP 服务器配置未缓存: {server_name}")
        result = await self._rpc(cfg, "tools/call", {"name": tool_name, "arguments": args or {}})
        parts: list[str] = []
        for item in (result.get("content") or []):
            text = item.get("text")
            if text:
                parts.append(str(text))
        text = "\n".join(parts)
        if result.get("isError"):
            raise RuntimeError(text[:300] or "MCP 工具返回错误")
        return text[:MCP_RESULT_LIMIT]

    async def _rpc(self, cfg: McpServerConfig, method: str, params: dict) -> dict:
        """执行一次 MCP JSON-RPC 调用。

        按传输类型分发：stdio 走子进程（line-delimited JSON），否则走 HTTP。
        """
        if cfg.transport == "stdio":
            return await self._rpc_stdio(cfg, method, params)
        return await self._rpc_http(cfg, method, params)

    async def _rpc_http(self, cfg: McpServerConfig, method: str, params: dict) -> dict:
        """HTTP/SSE JSON-RPC 调用。"""
        headers = dict(cfg.headers or {})
        headers["Content-Type"] = "application/json"
        if cfg.auth_token_encrypted:
            try:
                token = EncryptionUtils.decrypt(
                    *(_decode_token(cfg.auth_token_encrypted)),
                    _get_encryption_key(),
                ).decode("utf-8")
                headers["Authorization"] = f"Bearer {token}"
            except Exception as e:
                logger.warning(f"[MCP] Token 解密失败: {e}")
        # 内部服务令牌：让 McpBridge 能调用内置的受保护 MCP 端点
        import os as _os
        try:
            from pathlib import Path

            from dotenv import load_dotenv
            # backend/app/services/ai/agent -> parents[4] = backend
            env_path = Path(__file__).resolve().parents[4] / ".env"
            load_dotenv(env_path, override=True)
        except Exception:
            pass
        internal_token = _os.getenv("INTERNAL_API_TOKEN", "").strip()
        if internal_token:
            headers["X-Internal-Token"] = internal_token

        payload = {
            "jsonrpc": "2.0",
            "id": int(time.time() * 1000) % 1000000,
            "method": method,
            "params": params,
        }
        if not cfg.url:
            raise RuntimeError("HTTP 传输需要配置 url")
        async with httpx.AsyncClient(timeout=MCP_TIMEOUT, trust_env=False) as client:
            resp = await client.post(cfg.url, headers=headers, json=payload)
            resp.raise_for_status()
            body = resp.json()
            if "error" in body:
                raise RuntimeError(str(body["error"]))
            return body.get("result") or {}

    async def _rpc_stdio(self, cfg: McpServerConfig, method: str, params: dict) -> dict:
        """stdio 传输：启动子进程，按 line-delimited JSON 交换请求/响应。

        Windows 事件循环兼容（P0）：asyncio 的子进程支持（create_subprocess_exec）
        在 Windows 上**只有 ProactorEventLoop 才实现**，跑在 SelectorEventLoop 上会抛
        NotImplementedError。主后端 :8000 的事件循环可能是 Selector（疑被 asyncpg/psycopg
        或 uvicorn --reload 间接设定，无人显式 set_event_loop_policy），因此不能直接在
        当前 running loop 上 spawn。为不碰全局事件循环策略（避免破坏 DB 驱动），这里把
        整个 stdio 会话派发到**专职 Proactor 线程**执行，主 Selector loop 通过
        wrap_future 非阻塞等待结果。非 Windows 无此限制，直接在当前 loop 执行。
        """
        import os
        if not cfg.command:
            raise RuntimeError("stdio 传输需要配置启动命令 command")
        cmd_parts = _split_stdio_command(cfg.command)
        if not cmd_parts:
            raise RuntimeError("启动命令为空")
        env = dict(os.environ)
        for k, v in (cfg.headers or {}).items():
            env[str(k)] = str(v)
        # 症结3（运维）：npx 型 MCP 需要 npm 缓存目录可写。默认缓存
        # %LocalAppData%\npm-cache 若因权限/只读盘写不进，npx 会在下载/安装阶段失败。
        # 缓解办法（不硬编码具体路径）：在 MCP 配置的 headers 字段里注入环境变量，
        #   {"npm_config_cache": "<可写目录>"}（bridge 会把 headers 作为子进程 env 注入），
        # 或在启动后端前设置 npm_config_cache 指向可写目录。uvx（Python）同理可用
        # UV_CACHE_DIR / pip 缓存变量。此为环境/运维项，代码层不做路径硬编码。
        session = _stdio_session(cmd_parts, env, method, params)
        if os.name == "nt":
            # 独立线程跑会话（线程内 asyncio.run 自建 Proactor loop 支持子进程），
            # 主 Selector loop 用标准 run_in_executor 桥接，非阻塞等待、不挂死。
            loop = asyncio.get_running_loop()
            sync_session = _run_stdio_session_on_proactor_thread(session)
            return await loop.run_in_executor(None, sync_session)
        return await session


def _decode_token(encrypted: str) -> tuple[bytes, bytes]:
    """将存储的加密 token 解码为 (ciphertext, nonce)。"""
    value = json.loads(encrypted) if encrypted.startswith("{") else {"v": encrypted, "n": ""}
    return (
        base64.b64decode(value.get("v", "")),
        base64.b64decode(value.get("n", "")),
    )


_bridge_instance: Optional[McpBridge] = None


def get_mcp_bridge() -> McpBridge:
    global _bridge_instance
    if _bridge_instance is None:
        _bridge_instance = McpBridge()
    return _bridge_instance
