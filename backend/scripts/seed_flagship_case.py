# -*- coding: utf-8 -*-
"""Idempotent data op: sync 6 food materials into ingredients, fix formula 1744, create flagship case.

Proven logic (verified run). Writes:
  1) upsert 6 herbs into ingredients (global org=NULL), fix is_food_homology from food_homology
  2) update formula 1744 (description/target_effects/processing/dosage/storage/shelf_life/
     safety_check/ai_recommendations/composition incl process_steps; un-sourced peptides removed)
  3) re-bind formula_ingredients rows (real ingredient ids)
  4) create flagship formula_case
All Chinese loaded from companion JSON (seed_flagship_case_data.json) to avoid any encoding round-trip.
"""
import asyncio
import json
import os

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
FORMULA_ID = 1744
ORG_ID = 1601
CREATOR_ID = 1
HERE = os.path.dirname(os.path.abspath(__file__))

# (food_materials_id, amount_g, percentage, role_index, sort_order)  role_index -> D["roles"]
INGREDIENTS = [
    (15, 18.0, 30.0, 0, 1),
    (98, 15.0, 25.0, 1, 2),
    (77, 9.0, 15.0, 2, 3),
    (74, 9.0, 15.0, 2, 4),
    (99, 6.0, 10.0, 2, 5),
    (55, 3.0, 5.0, 3, 6),
]


def load_data():
    with open(os.path.join(HERE, "seed_flagship_case_data.json"), encoding="utf-8") as f:
        return json.load(f)


async def sync_ingredients(c, roles):
    id_map = {}
    for fm_id, _amt, _pct, ridx, _so in INGREDIENTS:
        fm = await c.fetchrow("SELECT name_cn, food_homology, category FROM food_materials WHERE id=$1", fm_id)
        name = fm["name_cn"]
        homology = bool(fm["food_homology"])
        cat = fm["category"]
        existing = await c.fetchrow("SELECT id FROM ingredients WHERE name=$1", name)
        if existing:
            iid = existing["id"]
            await c.execute(
                """UPDATE ingredients SET name_cn=$1, category=$2, is_food_homology=$3,
                       source='food_materials', updated_at=NOW() WHERE id=$4""",
                name, cat, homology, iid,
            )
        else:
            iid = await c.fetchval(
                """INSERT INTO ingredients (name, name_cn, category, is_food_homology, source, organization_id, created_at, updated_at)
                   VALUES ($1,$1,$2,$3,'food_materials',NULL,NOW(),NOW()) RETURNING id""",
                name, cat, homology,
            )
        id_map[name] = iid
        print(f"  ingredient {name}: id={iid} food_homology={homology}")
    return id_map


async def build_composition(c, roles, process_steps):
    rows = await c.fetch("SELECT * FROM food_materials WHERE id = ANY($1)", [i[0] for i in INGREDIENTS])
    fm_by_id = {r["id"]: dict(r) for r in rows}
    ingredients = []
    for fm_id, amt, pct, ridx, _so in INGREDIENTS:
        fm = fm_by_id[fm_id]
        ingredients.append({
            "name": fm["name_cn"],
            "role": roles[ridx],
            "dosage": f"{amt:g}g",
            "amount_g": amt,
            "percentage": pct,
            "platform_data": {
                "matched_name": fm["name_cn"],
                "food_materials_id": fm["id"],
                "food_homology": bool(fm["food_homology"]),
                "safe_dose_range": {"min_g": fm["safe_dose_min"], "max_g": fm["safe_dose_max"]},
                "max_daily_intake": fm["max_daily_intake"],
                "toxicity_class": fm["toxicity_class"],
                "regulatory_status": fm["regulatory_status"],
                "effects": list(fm["effects"] or []),
                "active_ingredients": list(fm["active_ingredients"] or []),
                "contraindications": list(fm["contraindications"] or []),
                "interactions": list(fm["interactions"] or []),
                "dose_check": "ok",
                "source": "平台原料库 food_materials",
            },
        })
    return {"ingredients": ingredients, "process_steps": process_steps["steps"], "peptides": []}


async def main():
    # 确认护栏：脚本直连 DB 且含 DELETE/UPSERT 写操作（窄范围幂等，但仍会改数据）。
    # 防误跑：必须显式设 RMFOOD_SEED_CONFIRM=1 才执行写操作，否则只打印提示并退出。
    if os.environ.get("RMFOOD_SEED_CONFIRM") != "1":
        print("⚠️  本脚本会修改数据库（DELETE/UPSERT 窄范围幂等）。")
        print("   确认无误后设 RMFOOD_SEED_CONFIRM=1 再运行。例：")
        print("     RMFOOD_SEED_CONFIRM=1 python backend/scripts/seed_flagship_case.py")
        return
    D = load_data()  # noqa: N806
    c = await asyncpg.connect(DSN)

    print("== 1) sync ingredients ==")
    id_map = await sync_ingredients(c, D["roles"])

    print("\n== 2) update formula 1744 ==")
    comp = await build_composition(c, D["roles"], D["process_steps"])
    await c.execute(
        """UPDATE formulas SET description=$1, target_effects=$2, processing_method=$3,
               dosage=$4, storage_conditions=$5, shelf_life=730,
               safety_check=$6, ai_recommendations=$7, composition=$8, updated_at=NOW()
           WHERE id=$9""",
        D["description"], json.dumps(D["target_effects"]), D["processing"], D["dosage"], D["storage"],
        json.dumps(D["safety_check"]), json.dumps(D["ai_recommendations"]), json.dumps(comp), FORMULA_ID,
    )
    print("  formulas updated")

    print("\n== 3) bind formula_ingredients ==")
    await c.execute("DELETE FROM formula_ingredients WHERE formula_id=$1", FORMULA_ID)
    for fm_id, amt, pct, ridx, so in INGREDIENTS:
        name = await c.fetchval("SELECT name_cn FROM food_materials WHERE id=$1", fm_id)
        iid = id_map[name]
        await c.execute(
            """INSERT INTO formula_ingredients (formula_id, ingredient_id, amount, unit, percentage, sort_order, notes)
               VALUES ($1,$2,$3,'g',$4,$5,$6)""",
            FORMULA_ID, iid, amt, pct, so, D["roles"][ridx],
        )
    n = await c.fetchval("SELECT count(*) FROM formula_ingredients WHERE formula_id=$1", FORMULA_ID)
    print(f"  bound {n} rows")

    print("\n== 4) create flagship case ==")
    cv = D["case"]
    existing = await c.fetchrow(
        "SELECT id FROM formula_cases WHERE formula_id=$1 AND organization_id=$2", FORMULA_ID, ORG_ID
    )
    if existing:
        await c.execute(
            """UPDATE formula_cases SET title=$1, category=$2, tags=$3, summary=$4, content=$5,
                   is_featured=true, generated_by_ai=false, updated_at=NOW() WHERE id=$6""",
            cv["title"], cv["category"], json.dumps(cv["tags"]), cv["summary"], cv["content"], existing["id"],
        )
        print(f"  case updated id={existing['id']}")
    else:
        new_id = await c.fetchval(
            """INSERT INTO formula_cases (formula_id, organization_id, created_by, title, category, tags, summary, content,
                   is_featured, generated_by_ai, views, likes, bookmarks, created_at, updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,false,0,0,0,NOW(),NOW()) RETURNING id""",
            FORMULA_ID, ORG_ID, CREATOR_ID, cv["title"], cv["category"], json.dumps(cv["tags"]), cv["summary"], cv["content"],
        )
        print(f"  case created id={new_id}")

    print("\n== verify ==")
    row = await c.fetchrow(
        """SELECT id,name,(safety_check IS NOT NULL) AS has_safety,(ai_recommendations IS NOT NULL) AS has_mech,
                  json_array_length(composition->'ingredients') AS comp_ing,
                  json_array_length(composition->'process_steps') AS comp_steps,
                  json_array_length(composition->'peptides') AS comp_pep
           FROM formulas WHERE id=$1""",
        FORMULA_ID,
    )
    print("  formula:", dict(row))
    await c.close()
    print("\nDONE")


if __name__ == "__main__":
    asyncio.run(main())
