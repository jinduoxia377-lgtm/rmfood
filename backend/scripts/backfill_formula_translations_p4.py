"""P4 回填脚本：1746 配方内容三语回填（方案 B 翻译表）

字段范围（已拍板）：
- composition.ingredients[].role  逐味 role（术语表可权威覆盖 en）
- description / processing_method  标量（需译文生产，建待审校行）
- ai_recommendations.mechanism.*   方解（需译文生产，建待审校行）

role 权威回填规则：
- DB 源 role 为裸字（君/臣/佐/使），查 terms 表前补 `药` 后缀（君→君药→sovereign drug）。
- en-US：terms.term_en 为权威译文（is_assisted=false）。
- de-DE：terms 无 term_de 列，诚实占位 term_en 兜底（is_assisted=true 待审校）。

用法：
    python scripts/backfill_formula_translations_p4.py --formula 1746 [--dry-run]
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
ENTITY = "formulas"

# 首期字段范围（点路径寻址）
SCALAR_FIELDS = ["description", "processing_method"]


async def _get_terms_map(db) -> dict[str, str]:
    """加载 terms 表 term→term_en 映射（含君药/臣药/佐药/使药）。"""
    rows = await db.fetch(
        "SELECT term, term_en FROM terms WHERE term_en IS NOT NULL"
    )
    return {r["term"]: r["term_en"] for r in rows}


async def _load_1746(db, formula_id: int):
    row = await db.fetchrow(
        "SELECT description, processing_method, composition::jsonb composition, "
        "ai_recommendations::jsonb mech FROM formulas WHERE id=$1",
        formula_id,
    )
    return row


def _collect_role_paths(composition: dict) -> list[tuple[str, str]]:
    """收集 composition.ingredients[].role 的 (field_path, 源role)。"""
    out: list[tuple[str, str]] = []
    ingredients = (composition or {}).get("ingredients") or []
    for i, item in enumerate(ingredients):
        role = (item or {}).get("role")
        if isinstance(role, str) and role.strip():
            out.append((f"composition.ingredients[{i}].role", role.strip()))
    return out


async def _upsert(db, formula_id: int, locale: str, field_path: str,
                  value: str, is_assisted: bool, dry: bool) -> None:
    if dry:
        print(f"  [dry] {locale} {field_path} = {value[:60]!r} assisted={is_assisted}")
        return
    await db.execute(
        "INSERT INTO translations "
        "(entity, entity_id, locale, field_path, value, is_assisted) "
        "VALUES ($1,$2,$3,$4,$5,$6) "
        "ON CONFLICT (entity, entity_id, locale, field_path) "
        "DO UPDATE SET value=EXCLUDED.value, is_assisted=EXCLUDED.is_assisted, "
        "updated_at=now()",
        ENTITY, formula_id, locale, field_path, value, is_assisted,
    )


async def _get_terms_map(db) -> dict[str, str]:
    rows = await db.fetch("SELECT term, term_en FROM terms WHERE term_en IS NOT NULL")
    return {r["term"]: r["term_en"] for r in rows}


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--formula", type=int, default=1746)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    dry = args.dry_run
    fid = args.formula

    db = await asyncpg.connect(DSN)
    row = await _load_1746(db, fid)
    if row is None:
        print(f"formula {fid} not found")
        await db.close()
        return

    comp = json.loads(row["composition"]) if isinstance(row["composition"], str) else row["composition"]
    if comp and isinstance(comp, str):
        comp = json.loads(comp)
    terms = await _get_terms_map(db)

    # 逐味 role 权威回填（en）+ de 占位（待审校）
    role_paths = _collect_role_paths(comp)
    print(f"roles found: {len(role_paths)}")
    en_hit = de_hit = 0
    for path, role in role_paths:
        term_key = role if role.endswith("药") else role + "药"
        term_en = terms.get(term_key) or terms.get(role)
        if term_en:
            await _upsert(db, fid, "en-US", path, term_en, False, dry)
            await _upsert(db, fid, "de-DE", path, term_en, True, dry)
            en_hit += 1
            de_hit += 1
        else:
            print(f"  ! no term for role {role!r} (key {term_key!r}) — 诚实降级中文")

    await db.close()
    print(f"DONE role en={en_hit} de={de_hit} / total={len(role_paths)}")


asyncio.run(main())
