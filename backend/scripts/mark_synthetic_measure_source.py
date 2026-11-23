"""
mark_synthetic_measure_source.py — 把合成行(synthetic_unverified)的 measure_source 标为 'none'。

背景: S3a 确定性回填按铁律对合成行「整组留 NULL、绝不填 measure_type」(T3)。但
measure_source 当前为 NULL(=未处理/漏填的观感)。方案 §4.4 T3 目标态是 measure_source='none'
(=显式不填的治理标记),让「刻意跳过」区别于「漏填」,供审计抽查。measure_type 仍留 NULL 不猜。

只 UPDATE measure_source 一列,且仅 provenance='synthetic_unverified' 且 measure_source IS NULL 的行。
幂等: 已是 'none' 的行不再改动。绝不碰 measure_type/needs_review/potency_direction/既有列。

范式: 默认 dry-run / --apply --yes-i-know / --rollback --yes-i-know / apply 前备份。
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

import asyncpg

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"
BACKUP = Path(__file__).with_name("mark_synthetic_source_backup.json")


def _parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Mark synthetic rows measure_source='none'")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--rollback", action="store_true")
    p.add_argument("--yes-i-know", action="store_true")
    return p.parse_args()


async def _targets(conn: asyncpg.Connection) -> list[asyncpg.Record]:
    return await conn.fetch(
        """
        SELECT id, measure_source
        FROM bioactive_peptides
        WHERE provenance = 'synthetic_unverified'
          AND measure_source IS NULL
        """
    )


async def _backup(rows: list[asyncpg.Record]) -> None:
    BACKUP.write_text(
        json.dumps({"ids": [r["id"] for r in rows], "old_measure_source": None}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


async def _apply(conn: asyncpg.Connection, rows: list[asyncpg.Record]) -> int:
    ids = [r["id"] for r in rows]
    if not ids:
        return 0
    status = await conn.execute(
        "UPDATE bioactive_peptides SET measure_source = 'none' WHERE id = ANY($1)", ids
    )
    return int(status.split()[-1])


async def _rollback(conn: asyncpg.Connection) -> int:
    if not BACKUP.exists():
        print("[ROLLBACK] 无备份文件,跳过")
        return 0
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    ids = data.get("ids", [])
    if not ids:
        return 0
    status = await conn.execute(
        "UPDATE bioactive_peptides SET measure_source = NULL WHERE id = ANY($1)", ids
    )
    return int(status.split()[-1])


async def main() -> int:
    args = _parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需显式 --yes-i-know")
        return 3

    conn = await asyncpg.connect(DB_DSN)
    try:
        if args.rollback:
            n = await _rollback(conn)
            print(f"[ROLLBACK] 已还原 {n} 行 measure_source=NULL")
            return 0

        rows = await _targets(conn)
        print(f"[范围] 合成行 measure_source IS NULL 待标记 = {len(rows)} 行")

        if not args.apply:
            print("[dry-run] 未写库。将把上述行 measure_source 置 'none'(measure_type 仍留 NULL)。")
            print("[dry-run] 确认后执行: --apply --yes-i-know")
            return 0

        await _backup(rows)
        n = await _apply(conn, rows)
        print(f"[APPLY] 已标记 {n} 行 measure_source='none'(合成行显式不填治理标记)")
        return 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
