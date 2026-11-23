"""
seed_measure_vocab.py — 播种 P0-S0 建的两张度量轴受控词表。

背景: 迁移 20261124_000003 只建了 peptide_measure_types / peptide_value_units 结构、
未插行(对齐 peptide_type P0「迁移只建结构」原则)。但 S3a 回填要写
bioactive_peptides.measure_type / value_unit,这两列有 FK 指向词表 code,
词表为空则 FK 拒绝(ForeignKeyViolationError)。本脚本补播种词表内容。

设计依据: docs/design/活性肽活性度量数据模型重构-P0方案.md §4.1 measure_type 字典 /
§4.2 value_unit 字典,并**对齐 activity_resolver.py 实际产出的 code**
(measure: IC50/IC90/EC50/EC90/KI/MIC/MBC/PERCENT + S3a 细分的
PERCENT_SCAVENGING/INHIBITION/PROLIFERATION/SPECIFIC_ACTIVITY/FOLD_CHANGE/UNSPECIFIED;
unit: uM/mM/nM/ug/mL/mg/mL/%/IU/mg/fold —— 用 resolver 归一后的形态,保证 FK 命中)。

诚实铁律: 词表 code 是分类学设计(可设计);不编造任何「某 code 有 N 条肽」统计。

范式: 照抄 seed_peptide_type_categories.py —— 默认 dry-run / --apply --yes-i-know /
--rollback --yes-i-know / 幂等(ON CONFLICT DO NOTHING + 固定值 UPDATE)。

用法:
  python scripts/seed_measure_vocab.py            # dry-run
  python scripts/seed_measure_vocab.py --apply --yes-i-know
  python scripts/seed_measure_vocab.py --rollback --yes-i-know
"""

from __future__ import annotations

import argparse
import asyncio
import sys

import asyncpg

DB_DSN = "postgresql://postgres:password@localhost:5432/rmfood"

# ---------------------------------------------------------------------------
# 受控词表内容（分类学设计，非统计数据）
# ---------------------------------------------------------------------------

# measure_type: code -> (name_cn, name_en, default_potency_direction, sort_order)
MEASURE_TYPES: dict[str, tuple[str, str, str, int]] = {
    "IC50": ("半数抑制浓度", "Half-maximal inhibitory concentration", "LOWER_IS_STRONGER", 10),
    "IC90": ("90%抑制浓度", "90% inhibitory concentration", "LOWER_IS_STRONGER", 11),
    "EC50": ("半数有效浓度", "Half-maximal effective concentration", "LOWER_IS_STRONGER", 12),
    "EC90": ("90%有效浓度", "90% effective concentration", "LOWER_IS_STRONGER", 13),
    "KI": ("抑制常数", "Inhibition constant", "LOWER_IS_STRONGER", 14),
    "MIC": ("最小抑菌浓度", "Minimum inhibitory concentration", "LOWER_IS_STRONGER", 15),
    "MBC": ("最小杀菌浓度", "Minimum bactericidal concentration", "LOWER_IS_STRONGER", 16),
    "PERCENT_INHIBITION": ("抑制率", "Percent inhibition", "HIGHER_IS_STRONGER", 20),
    "PERCENT_SCAVENGING": ("清除率", "Percent scavenging", "HIGHER_IS_STRONGER", 21),
    "PERCENT_PROLIFERATION": ("增殖抑制率", "Percent proliferation inhibition", "HIGHER_IS_STRONGER", 22),
    "PERCENT": ("百分比(未细分)", "Percent (unspecified subtype)", "HIGHER_IS_STRONGER", 23),
    "SPECIFIC_ACTIVITY": ("比活", "Specific activity", "HIGHER_IS_STRONGER", 30),
    "FOLD_CHANGE": ("倍数变化", "Fold change", "UNSPECIFIED", 31),
    "UNSPECIFIED": ("未判定", "Unspecified measure type", "UNSPECIFIED", 99),
}

# value_unit: code -> (name_cn, unit_family, sort_order)
# unit_family ∈ CONCENTRATION / PERCENT / ENZYME / FOLD / OTHER
# 注: ug/mL 与 mg/mL 分列(差 1000 倍,不混桶); ng/mL 若出现需另议(方案 §4.2 警示)。
VALUE_UNITS: dict[str, tuple[str, str, int]] = {
    "uM": ("微摩尔每升", "CONCENTRATION", 10),
    "mM": ("毫摩尔每升", "CONCENTRATION", 11),
    "nM": ("纳摩尔每升", "CONCENTRATION", 12),
    "ug/mL": ("微克每毫升", "CONCENTRATION", 20),
    "mg/mL": ("毫克每毫升", "CONCENTRATION", 21),
    "%": ("百分比", "PERCENT", 30),
    "IU/mg": ("国际单位每毫克", "ENZYME", 40),
    "fold": ("倍数", "FOLD", 50),
}


def _parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Seed peptide_measure_types / peptide_value_units")
    p.add_argument("--apply", action="store_true", help="真正写库(默认 dry-run)")
    p.add_argument("--rollback", action="store_true", help="回滚(删除本脚本播种的行)")
    p.add_argument("--yes-i-know", action="store_true", help="危险操作确认")
    return p.parse_args()


async def _seed(conn: asyncpg.Connection) -> tuple[int, int]:
    m_ins = 0
    for code, (cn, en, direction, order) in MEASURE_TYPES.items():
        row = await conn.fetchrow(
            """
            INSERT INTO peptide_measure_types
                (code, name_cn, name_en, default_potency_direction, sort_order, is_active, source)
            VALUES ($1, $2, $3, $4, $5, true, 'seed_measure_vocab')
            ON CONFLICT (code) DO UPDATE SET
                name_cn = EXCLUDED.name_cn,
                name_en = EXCLUDED.name_en,
                default_potency_direction = EXCLUDED.default_potency_direction,
                sort_order = EXCLUDED.sort_order
            RETURNING (xmax = 0) AS inserted
            """,
            code, cn, en, direction, order,
        )
        if row["inserted"]:
            m_ins += 1

    u_ins = 0
    for code, (cn, family, order) in VALUE_UNITS.items():
        row = await conn.fetchrow(
            """
            INSERT INTO peptide_value_units
                (code, name_cn, unit_family, sort_order, is_active, source)
            VALUES ($1, $2, $3, $4, true, 'seed_measure_vocab')
            ON CONFLICT (code) DO UPDATE SET
                name_cn = EXCLUDED.name_cn,
                unit_family = EXCLUDED.unit_family,
                sort_order = EXCLUDED.sort_order
            RETURNING (xmax = 0) AS inserted
            """,
            code, cn, family, order,
        )
        if row["inserted"]:
            u_ins += 1

    return m_ins, u_ins


async def _rollback(conn: asyncpg.Connection) -> None:
    m_codes = list(MEASURE_TYPES.keys())
    u_codes = list(VALUE_UNITS.keys())
    await conn.execute("DELETE FROM peptide_measure_types WHERE code = ANY($1)", m_codes)
    await conn.execute("DELETE FROM peptide_value_units WHERE code = ANY($1)", u_codes)


async def main() -> int:
    args = _parse_args()
    if (args.apply or args.rollback) and not args.yes_i_know:
        print("[REFUSING] --apply/--rollback 需显式 --yes-i-know")
        return 3

    conn = await asyncpg.connect(DB_DSN)
    try:
        if args.rollback:
            await _rollback(conn)
            print(f"[ROLLBACK] 已删除 measure_types={len(MEASURE_TYPES)} value_units={len(VALUE_UNITS)} 行(若存在)")
            return 0

        m_before = await conn.fetchval("SELECT COUNT(*) FROM peptide_measure_types")
        u_before = await conn.fetchval("SELECT COUNT(*) FROM peptide_value_units")
        print(f"[范围] peptide_measure_types 现有={m_before}  peptide_value_units 现有={u_before}")
        print(f"[计划] 将播种 measure_types={len(MEASURE_TYPES)} 个 code / value_units={len(VALUE_UNITS)} 个 code")

        if not args.apply:
            print("[dry-run] 未写库。确认后执行: --apply --yes-i-know")
            print(f"[dry-run] measure_types codes = {sorted(MEASURE_TYPES.keys())}")
            print(f"[dry-run] value_units codes = {sorted(VALUE_UNITS.keys())}")
            return 0

        m_ins, u_ins = await _seed(conn)
        m_after = await conn.fetchval("SELECT COUNT(*) FROM peptide_measure_types")
        u_after = await conn.fetchval("SELECT COUNT(*) FROM peptide_value_units")
        print(f"[APPLY] 新插入 measure={m_ins} unit={u_ins}; 词表现有 measure={m_after} unit={u_after}")
        print("[APPLY] 完成。FK fk_bp_measure_type / fk_bp_value_unit 现可命中。")
        return 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
