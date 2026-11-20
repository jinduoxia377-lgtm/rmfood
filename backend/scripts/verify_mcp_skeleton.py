"""RMFOODFP stdio MCP 服务器 —— 端到端验证脚本。

以子进程拉起 server.py，通过 stdin/stdout 走一遍完整 MCP 握手：
    initialize → notifications/initialized → tools/list
    → tools/call(search_herbs) → tools/call(get_ingredient)
    → tools/call(search_herbs 拼音，信息性) → 未知方法

断言策略（诚实）：
- 先在本进程探测 DB 是否可达，据此设定期望的 ``_source``：
  DB 可达 → 期望 ``source=db``（真实库数据）；
  DB 不可达 → 期望 ``source=sample``（优雅降级，不崩）。
- search/get 主用例用中文名「茯苓」（db 与 sample 均能命中），断言命中 + source 正确。
- 额外一条 search_herbs('huo')（拼音首字母）为**信息性**用例：真实模型 FoodMaterial
  无 pinyin 列，db 路径下 'huo' 命中 0 条属预期；此用例仅证明不崩，不断言命中。

用法：
    D:/RMFOODFP/backend/venv/Scripts/python.exe D:/RMFOODFP/backend/scripts/verify_mcp_skeleton.py

退出码 0 = 全部断言通过；1 = 有失败。仅用于骨架验证，不属于产品代码。
"""
from __future__ import annotations

import asyncio
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

BACKEND = Path(__file__).resolve().parents[1]
SERVER = BACKEND / "app" / "mcp_server" / "server.py"
PY = sys.executable  # 用当前（venv）解释器


def _probe_db_reachable() -> bool:
    """在本进程探测 DB 可达性，决定期望的 _source。探测失败不致命。"""
    try:
        sys.path.insert(0, str(BACKEND))
        from app.mcp_server.db import warmup

        return asyncio.run(warmup())
    except Exception:
        return False


def _requests() -> list[str]:
    return [
        json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize",
                    "params": {"protocolVersion": "2024-11-05", "capabilities": {}}}),
        json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}),
        json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
        json.dumps({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                    "params": {"name": "search_herbs", "arguments": {"query": "茯苓", "limit": 5}}}),
        json.dumps({"jsonrpc": "2.0", "id": 4, "method": "tools/call",
                    "params": {"name": "get_ingredient", "arguments": {"name": "茯苓"}}}),
        json.dumps({"jsonrpc": "2.0", "id": 6, "method": "tools/call",
                    "params": {"name": "search_herbs", "arguments": {"query": "huo", "limit": 5}}}),
        json.dumps({"jsonrpc": "2.0", "id": 5, "method": "nope/method"}),
    ]


def _content_text(msg: dict) -> str:
    result = msg.get("result", {})
    content = result.get("content") or [{}]
    return content[0].get("text", "") if isinstance(content, list) else ""


def main() -> int:
    db_ok = _probe_db_reachable()
    expected = "db" if db_ok else "sample"

    payload = ("\n".join(_requests()) + "\n").encode("utf-8")
    proc = subprocess.run(
        [PY, str(SERVER), "--tenant", "1"],
        input=payload, capture_output=True, timeout=60,
    )

    by_id: dict[Any, dict] = {}
    for line in proc.stdout.decode("utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        if "id" in msg:
            by_id[msg["id"]] = msg

    checks: list[tuple[str, bool, str]] = []

    init = by_id.get(1, {}).get("result", {})
    checks.append(("initialize 返回 protocolVersion", init.get("protocolVersion") == "2024-11-05",
                   str(init.get("protocolVersion"))))
    checks.append(("initialize 返回 serverInfo.name=rmfood-mcp",
                   init.get("serverInfo", {}).get("name") == "rmfood-mcp",
                   str(init.get("serverInfo", {}).get("name"))))

    tools = by_id.get(2, {}).get("result", {}).get("tools", [])
    names = [t["name"] for t in tools]
    # 工具数会随并行扩展（P1）增长，故不断言具体数量，只断言 ≥2 且含 P0 两工具。
    checks.append(("tools/list 暴露 ≥2 工具（含 P0 两工具）",
                   len(tools) >= 2 and "search_herbs" in names and "get_ingredient" in names,
                   f"{len(tools)}个: {names}"))
    checks.append(("工具含 search_herbs", "search_herbs" in names, ""))
    checks.append(("工具含 get_ingredient", "get_ingredient" in names, ""))

    # ── search_herbs('茯苓')：命中 + source 正确 ──
    text3 = _content_text(by_id.get(3, {}))
    checks.append((
        f"search_herbs('茯苓') 命中且 source={expected}",
        "茯苓" in text3 and f"source={expected}" in text3,
        text3.splitlines()[0] if text3 else "<空>",
    ))

    # ── get_ingredient('茯苓')：命中 + source 正确 + 真实数据特征 ──
    text4 = _content_text(by_id.get(4, {}))
    # db 路径含「功效: 利水渗湿…」等真实 effects；sample 路径含「四气/归经」。两者都含茯苓+source。
    checks.append((
        f"get_ingredient('茯苓') 返回数据且 source={expected}",
        "茯苓" in text4 and f"source={expected}" in text4,
        (text4.splitlines()[0] if text4 else "<空>"),
    ))

    # ── search_herbs('huo')：信息性（拼音字段缺失，db 命中 0 属预期）──
    text6 = _content_text(by_id.get(6, {}))
    checks.append((
        "(信息) search_herbs('huo') 不崩（模型无 pinyin 列）",
        bool(text6),
        text6.splitlines()[0] if text6 else "<空>",
    ))

    err5 = by_id.get(5, {}).get("error", {})
    checks.append(("未知方法返回 -32601", err5.get("code") == -32601, str(err5.get("code"))))

    print("=" * 64)
    print("RMFOODFP stdio MCP 骨架验证")
    print(f"DB 可达: {db_ok}  →  期望 _source = {expected}")
    print("=" * 64)
    ok = True
    for name, passed, detail in checks:
        mark = "PASS" if passed else "FAIL"
        if not passed:
            ok = False
        print(f"[{mark}] {name}" + (f"  → {detail}" if detail else ""))

    print("-" * 64)
    print("get_ingredient('茯苓') 真实返回原文:")
    print(text4 or "<空>")
    print("=" * 64)
    print("结果:", "全部通过 [OK]" if ok else "存在失败 [FAIL]")
    if proc.stderr:
        print("--- server stderr ---")
        print(proc.stderr.decode("utf-8", "replace"))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
