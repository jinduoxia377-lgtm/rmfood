"""清理 ai_mcp_servers 中的测试 fixture 垃圾数据（幂等，默认 dry-run）。

背景（问题 B，P0 数据污染）：
    tests/api/test_task_team_api.py 的 TestMcpServer 直接对真实 DB 写入
    McpServerConfig（tenant_id=1, visibility='org'，name=pubmed_{uid}/server_{uid}），
    且无清理，导致测试残留。这些行因 P0-1 隔离开关把 tenant_id=1 的 org 模板并入
    所有租户可见，124 条垃圾淹没真实服务器（如 github id=16, tenant 1601）。

垃圾行特征（三者同时满足才判为垃圾，避免误删真实模板）：
    1. name 形如 pubmed_<纯数字> 或 server_<纯数字>（_make_unique_id 生成的自动命名）
    2. tenant_id == 1（SYSTEM_TENANT_ID 平台共享桶）
    3. transport == 'http' 且 url 为占位（http://localhost:9999/mcp）——fixture 痕迹
    注：github（内置真实服务器）不满足上述 name 模式，天然不会被匹配。

用法：
    python backend/scripts/cleanup_mcp_fixture_garbage.py            # dry-run，仅打印
    python backend/scripts/cleanup_mcp_fixture_garbage.py --apply    # 真正删除
"""
import asyncio
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import delete, select  # noqa: E402

from app.core.database.session import async_session_factory  # noqa: E402
from app.models.mcp_server import McpServerConfig  # noqa: E402

# fixture 自动命名的精确模式（pubmed_/server_ + 纯数字 id）
_GARBAGE_NAME = re.compile(r"^(pubmed|server)_\d+$")
# fixture 占位 URL
_GARBAGE_URL = "http://localhost:9999/mcp"
# 仅清理平台共享桶
_SYSTEM_TENANT_ID = 1


async def main(apply: bool = False) -> None:
    async with async_session_factory() as db:
        rows = (await db.execute(
            select(McpServerConfig).where(
                McpServerConfig.tenant_id == _SYSTEM_TENANT_ID,
            )
        )).scalars().all()

        garbage = [
            r for r in rows
            if _GARBAGE_NAME.match(r.name or "")
            and (r.url or "") == _GARBAGE_URL
            and r.transport == "http"
        ]
        print(f"[scan] tenant_id={_SYSTEM_TENANT_ID} 总行数={len(rows)}")
        print(f"[scan] 命中垃圾 fixture 行数={len(garbage)}")
        if not garbage:
            print("[scan] 无垃圾行，无需清理")
            return

        ids = sorted(r.id for r in garbage)
        print(f"[will-delete] ids({len(ids)})={ids}")
        for r in garbage:
            print(f"  - id={r.id} name={r.name} tenant={r.tenant_id} url={r.url} visibility={r.visibility}")

        # 保留清单（非垃圾的真实模板/服务器），供复核
        kept = [r for r in rows if r not in garbage]
        print(f"[kept] 保留 {len(kept)} 行（含 github 等真实服务器）：")
        for r in kept[:20]:
            print(f"  + id={r.id} name={r.name} tenant={r.tenant_id} url={r.url}")

        if not apply:
            print("\n[dry-run] 未删除任何行。复核无误后追加 --apply 执行真实删除。")
            return

        result = await db.execute(
            delete(McpServerConfig).where(McpServerConfig.id.in_(ids))
        )
        await db.commit()
        print(f"\n[apply] 已删除 {result.rowcount} 行")


if __name__ == "__main__":
    asyncio.run(main(apply="--apply" in sys.argv))
