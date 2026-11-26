"""肽DB 缺口6：APD 来源行 measure_source 回填（none）——幂等回填脚本。

用途
----
bioactive_peptides 表中来源为 APD（标识键 source_version='APD2024'）的 3304 行，
其 measure_source 历史上 100% 为 NULL（未标注）。本脚本将其安全回填为既有受控词
`none`，使 NULL 不再表示"来源未知"。

受控词选型依据（诚实溯源，2026-11-26 第48批核查）
------------------------------------------------
【为何用既有词 none，而非新造 apd_fasta】
回填前核查发现 measure_source 列有 CHECK 约束
  ck_bioactive_peptides_ck_bp_measure_source
白名单 = ['literature','parsed_regex','derived','none']，新造词 apd_fasta 不在内，
回填须先 ALTER 约束（schema 迁移），风险/面远超纯数据写。故改用既有受控词：

  - none：语义="本行无定量活性值"。APD 行是 APD2024 FASTA 序列记录、无定量活性值，
          语义精确。**先例**：已有 264 行 literature_confirmed|none（同为 literature
          来源且无定量值）+ 378 行 pubmed_audited|none 均用 none——none 非合成行专属，
          是"无定量值"的通用诚实标注。选 none 与这 264 同类行完全一致。
  - literature：白名单内但当前 0 行使用、语义未确立，不冒用。
  - parsed_regex / derived：语义不符（APD 非正则解析/非推导）。

APD 来源身份无需 measure_source 承载——已由 source_version='APD2024' 与 source_url
（...APD2024.fasta）明确记录。measure_source 只需诚实表达"无定量值"= none。

【达成缺口6 目标】NULL(未知) -> none(已知：无定量值)，消除"来源未知"歧义，
且零 schema 迁移、与既有 264 同类行口径一致。

为何用脚本而非裸 SQL
--------------------
幂等（可重复执行，只补 NULL 不覆盖已有值）；带 dry-run 预览；限定 WHERE 双条件
（measure_source IS NULL AND source_version='APD2024'）确保精准命中不误伤其它行。

用法
----
  # 默认 dry-run：只报告将影响多少行，不写库（安全预览）
  python scripts/data/backfill_measure_source_apd.py

  # 实跑：真正回填（确认 dry-run 数字符合预期后再执行）
  python scripts/data/backfill_measure_source_apd.py --apply

连接：使用 app 的 async_session_factory（读 DATABASE__* 环境变量）。
  - 本地 dev DB（localhost:5432/rmfood）可直接跑。
  - 生产 106.12.20.131：**须由运维在服务器容器内执行**（本脚本不直连生产），
    执行前先跑 dry-run 确认命中行数，回填属数据写、建议低峰期 + 备份后进行。

幂等性：重复执行时，已回填为 none 的行不再命中 WHERE（measure_source IS NULL
为假），影响行数归 0，安全。
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys

# 让脚本可从 backend/ 目录直接运行（加入 app 包搜索路径）
sys.path.insert(
    0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
)

from sqlalchemy import text

from app.core.database.session import async_session_factory

# 受控词：none = "本行无定量活性值"（既有受控词，见模块 docstring 选型依据）。
# 不新造 apd_fasta：CHECK 约束白名单不含它，回填须 ALTER 约束（schema 迁移），风险过高；
# 且 none 与既有 264 行 literature_confirmed|none 同类行口径一致。
TARGET_MEASURE_SOURCE = "none"

# 精准命中条件：仅补 APD 来源且 measure_source 仍为 NULL 的行（幂等 + 不误伤）
MATCH_SQL = text(
    """
    SELECT count(*) AS n
    FROM bioactive_peptides
    WHERE measure_source IS NULL
      AND source_version = 'APD2024'
    """
)

BACKFILL_SQL = text(
    """
    UPDATE bioactive_peptides
    SET measure_source = :ms
    WHERE measure_source IS NULL
      AND source_version = 'APD2024'
    """
)


async def _count_target() -> int:
    """统计当前将命中（待回填）的行数。"""
    async with async_session_factory() as session:
        r = await session.execute(MATCH_SQL)
        return int(r.scalar() or 0)


async def _count_apd_total() -> int:
    """统计 APD 来源总行数（用于交叉校验）。"""
    async with async_session_factory() as session:
        r = await session.execute(
            text("SELECT count(*) FROM bioactive_peptides WHERE source_version='APD2024'")
        )
        return int(r.scalar() or 0)


async def _distribution() -> list[tuple]:
    """回填后 measure_source 取值分布（自洽校验用）。"""
    async with async_session_factory() as session:
        r = await session.execute(
            text(
                "SELECT coalesce(measure_source,'(NULL)') AS ms, count(*) AS n "
                "FROM bioactive_peptides GROUP BY 1 ORDER BY n DESC"
            )
        )
        return [(row._mapping["ms"], int(row._mapping["n"])) for row in r.fetchall()]


async def main(apply: bool) -> int:
    print("=" * 60)
    print(f"=== 肽DB 缺口6：APD 行 measure_source 回填 -> {TARGET_MEASURE_SOURCE} ===")
    print("=" * 60)
    mode = "APPLY（实跑写库）" if apply else "DRY-RUN（仅预览，不写库）"
    print(f"模式: {mode}\n")

    apd_total = await _count_apd_total()
    target = await _count_target()
    print(f"APD 来源总行数 (source_version='APD2024'): {apd_total}")
    print(f"其中 measure_source 仍为 NULL（将回填）  : {target}")

    if target == 0:
        print("\n[PASS] 无待回填行（可能已回填过，幂等）。")
        dist = await _distribution()
        print("\n当前 measure_source 分布:")
        for ms, n in dist:
            print(f"  {ms:<16} {n}")
        return 0

    if not apply:
        print(
            f"\n[DRY-RUN] 将回填 {target} 行 -> measure_source='{TARGET_MEASURE_SOURCE}'。"
        )
        print("确认数字符合预期后，加 --apply 实跑。未写库。")
        return 0

    # 实跑
    async with async_session_factory() as session:
        result = await session.execute(BACKFILL_SQL, {"ms": TARGET_MEASURE_SOURCE})
        await session.commit()
        affected = result.rowcount
    print(f"\n[APPLY] 已回填 {affected} 行。")

    # 回填后校验
    remaining = await _count_target()
    dist = await _distribution()
    print("\n回填后 measure_source 分布:")
    for ms, n in dist:
        print(f"  {ms:<16} {n}")
    print(f"\n剩余 APD NULL 行: {remaining}")
    if remaining == 0:
        print("[PASS] APD 行 measure_source 已全部标注，无残留 NULL。")
        return 0
    else:
        print(f"[WARN] 仍有 {remaining} 行 APD NULL（异常，请核查）。")
        return 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="APD 行 measure_source 幂等回填（默认 dry-run）"
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="实跑写库（默认仅 dry-run 预览）",
    )
    args = parser.parse_args()
    sys.exit(asyncio.run(main(apply=args.apply)))
