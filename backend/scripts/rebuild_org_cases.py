# -*- coding: utf-8 -*-
"""重建 org-1601 配方案例：
  1) 删除 12 条跨租户错配脏案例（案例 org=1601 但关联配方 org=1201，标题错配）
  2) 保留旗舰案例 id=13（1744）
  3) 为 org-1601 其余有真成分的配方，基于 composition/formula_ingredients 真值生成诚实案例
内容只用平台真实数据（成分名/剂量/占比），不编造功效、来源、统计。
"""
import asyncio

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
ORG = 1601
CREATOR = 1
KEEP_FORMULA = 1744  # 旗舰，已有案例 id=13


def build_content(name, ings):
    ing_rows = "\n".join(
        f"| {g['name']} | {g.get('amount', '—')} | {g.get('percentage', '—')} |"
        for g in ings
    )
    return f"""# {name}

> 本案例由平台配方数据自动生成，成分与剂量取自配方真实记录。辅助参考，不替代医师诊断与治疗。

## 配方组成

| 成分 | 剂量 | 占比(%) |
|---|---|---|
{ing_rows}

## 说明

- 本配方为平台内测试/审计记录，成分与剂量以上表平台真值为准。
- 未附功效、来源文献与安全性评估：平台未记录相关循证数据，不编造。
- 如需正式配方案例，请参照旗舰案例《枸杞桑椹决明明目饮》范式补全辨证、SOP、安全性与监测。

> 辅助调理，不能替代医师诊断与治疗。
"""


async def main():
    c = await asyncpg.connect(DSN)

    # 1) 删除跨租户错配脏案例（org=1601 但配方 org=1201）
    dirty = await c.fetch("""
        SELECT c.id FROM formula_cases c JOIN formulas f ON f.id=c.formula_id
        WHERE c.organization_id=$1 AND f.organization_id IS DISTINCT FROM $1
    """, ORG)
    ids = [r["id"] for r in dirty]
    if ids:
        await c.execute("DELETE FROM formula_cases WHERE id = ANY($1)", ids)
    print(f"deleted {len(ids)} tenant-mismatch cases: {ids}")

    # 2) 为 org-1601 其余有真成分的配方建案例
    created = 0
    rows = await c.fetch("""
        SELECT f.id, f.name, f.code, f.status, f.composition,
               (SELECT json_agg(json_build_object('name', i.name_cn, 'amount', fi.amount, 'percentage', fi.percentage)
                                ORDER BY fi.sort_order)
                FROM formula_ingredients fi JOIN ingredients i ON i.id=fi.ingredient_id
                WHERE fi.formula_id=f.id) AS bound
        FROM formulas f WHERE f.organization_id=$1 AND f.id <> $2 ORDER BY f.id
    """, ORG, KEEP_FORMULA)

    for r in rows:
        comp = r["composition"] or {}
        if isinstance(comp, str):
            import json as _json
            comp = _json.loads(comp)
        ings = comp.get("ingredients") or r["bound"] or []
        if isinstance(ings, str):
            import json as _json
            ings = _json.loads(ings)
        ings = [g for g in ings if g.get("name")]
        if not ings:
            continue  # 无真成分不建案例
        name = r["name"]
        title = f"{name}——平台配方数据案例"
        summary = "基于平台配方真实成分记录生成的参考案例，成分与剂量见正文；未附功效与安全性评估。"
        existing = await c.fetchval(
            "SELECT id FROM formula_cases WHERE formula_id=$1 AND organization_id=$2", r["id"], ORG
        )
        if existing:
            continue
        await c.execute(
            """INSERT INTO formula_cases (formula_id, organization_id, created_by, title, category, tags, summary, content,
                   is_featured, generated_by_ai, views, likes, bookmarks, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,true,0,0,0,NOW(),NOW())""",
            r["id"], ORG, CREATOR, title, "配方参考", '["平台数据", "自动生成"]', summary,
            build_content(name, ings),
        )
        created += 1
        print(f"  + case for formula {r['id']} {name} ({len(ings)} ings)")

    print(f"\ncreated {created} grounded cases")
    total = await c.fetchval("SELECT count(*) FROM formula_cases WHERE organization_id=$1", ORG)
    print(f"org-1601 cases now: {total}")
    await c.close()


asyncio.run(main())
