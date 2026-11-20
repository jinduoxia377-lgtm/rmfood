"""最小本地 stdio MCP server —— 零依赖手写 JSON-RPC，用于端到端验证 McpBridge 的 stdio 传输。

不依赖 mcp SDK（避开 1.x/2.x API 改名问题），直接按 MCP 协议在 stdin/stdout 交换
line-delimited JSON-RPC。支持 bridge 实际会调用的三个方法：
- initialize   → 返回 protocolVersion/capabilities/serverInfo
- tools/list   → 返回两个工具 echo / add 的 JSON Schema
- tools/call   → 执行 echo（回显）或 add（加法），返回 MCP content

用法（作为 MCP stdio 服务器配置的 command，路径建议用正斜杠以规避 shlex 反斜杠转义）：
    D:/RMFOODFP/backend/venv/Scripts/python.exe D:/RMFOODFP/backend/scripts/demo_stdio_mcp_server.py
"""
import json
import sys

TOOLS_SCHEMA = [
    {
        "name": "echo",
        "description": "回显输入文本，验证 stdio 工具调用链路",
        "inputSchema": {
            "type": "object",
            "properties": {"text": {"type": "string", "description": "要回显的文本"}},
            "required": ["text"],
        },
    },
    {
        "name": "add",
        "description": "返回 a+b，验证带参数的工具调用",
        "inputSchema": {
            "type": "object",
            "properties": {"a": {"type": "integer"}, "b": {"type": "integer"}},
            "required": ["a", "b"],
        },
    },
]


def _result(req_id, result):
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _handle(method: str, params: dict, req_id):
    if method == "initialize":
        return _result(req_id, {
            "protocolVersion": "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "demo-stdio", "version": "1.0.0"},
        })
    if method == "notifications/initialized":
        return None  # 通知无需响应
    if method == "tools/list":
        return _result(req_id, {"tools": TOOLS_SCHEMA})
    if method == "tools/call":
        name = (params or {}).get("name", "")
        args = (params or {}).get("arguments") or {}
        if name == "echo":
            text = f"echo: {args.get('text', '')}"
        elif name == "add":
            text = str(int(args.get("a", 0)) + int(args.get("b", 0)))
        else:
            return _result(req_id, {
                "content": [{"type": "text", "text": f"未知工具: {name}"}],
                "isError": True,
            })
        return _result(req_id, {"content": [{"type": "text", "text": text}]})
    # 未知方法 → 返回 JSON-RPC error
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}


def main() -> None:
    # 关键：写 stdout 后立即 flush，否则 bridge 的 readline 会一直阻塞等到超时。
    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        try:
            req = json.loads(raw)
        except json.JSONDecodeError:
            continue
        resp = _handle(req.get("method", ""), req.get("params") or {}, req.get("id"))
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
