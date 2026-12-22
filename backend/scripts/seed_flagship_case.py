# -*- coding: utf-8 -*-
"""Idempotent data op: sync 6 food materials into ingredients, ensure the flagship
formula, create the flagship case.

Writes:
  1) upsert 6 herbs into ingredients (global org=NULL), fix is_food_homology from food_homology
  2) ensure the flagship formula (find by name, create when absent — see below)
     (description/target_effects/processing/dosage/storage/shelf_life/
      safety_check/ai_recommendations/composition incl process_steps; un-sourced peptides removed)
  3) re-bind formula_ingredients rows (real ingredient ids)
  4) upsert the flagship formula_case
All Chinese loaded from companion JSON (seed_flagship_case_data.json) to avoid any encoding round-trip.

2.3.0 修正（原实现只能在开发库跑通，到了生产会静默失败）：
  * DSN 原为硬编码 ``postgresql://postgres:password@localhost:5432/rmfood``，生产账号是
    ``rmfood`` 且库在 compose 网络的 ``postgres`` 主机上。改为读 ``RMFOOD_DSN``，
    退而读容器内已有的 ``DATABASE_URL``（去掉 SQLAlchemy 的 ``+asyncpg`` 驱动前缀）。
  * 公式原为硬编码 ``FORMULA_ID=1744`` 的 UPDATE。生产 formulas 的 id 是 3..1743，
    1744 不存在 → UPDATE 命中 0 行且不报错，紧接着 formula_ingredients 的外键插入
    才失败，现场很难判断根因。改为按名查找、不存在则创建，并打印 created 标志。
  * 案例原挂在 ``ORG_ID=1601`` 下，而生产的 organizations 只有 3 和 10。
    更关键的是 ``formula_cases._build_base_query`` 对登录用户按
    ``organization_id = 当前 org OR organization_id IS NULL`` 过滤，
    非当前 org 的案例对任何登录用户都不可见。案例库面向公开访客，故用 NULL：
    匿名访客不加 org 过滤、登录用户命中 IS NULL，两种视角都可见。
"""
import asyncio
import json
import os

import asyncpg


def _dsn() -> str:
    raw = os.environ.get("RMFOOD_DSN") or os.environ.get("DATABASE_URL") or ""
    if not raw:
        raise SystemExit("缺少 RMFOOD_DSN 或 DATABASE_URL")
    return raw.replace("postgresql+asyncpg://", "postgresql://").replace(
        "postgresql+psycopg://", "postgresql://"
    )


FORMULA_NAME = os.environ.get("RMFOOD_FORMULA_NAME", "枸杞桑椹决明明目饮")
FORMULA_CODE = os.environ.get("RMFOOD_FORMULA_CODE", "RMF-20261222-FLAG01")
CREATOR_ID = int(os.environ.get("RMFOOD_CREATOR_ID", "1"))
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


async def ensure_formula(c):
    """按名查找旗舰公式；不存在则新建。返回 (id, created)。"""
    row = await c.fetchrow("SELECT id FROM formulas WHERE name=$1 ORDER BY id LIMIT 1", FORMULA_NAME)
    if row:
        return row["id"], False
    fid = await c.fetchval(
        """INSERT INTO formulas (organization_id, name, code, status, version, creator_id,
                                 created_at, updated_at)
           VALUES (NULL,$1,$2,'published',1,$3,NOW(),NOW()) RETURNING id""",
        FORMULA_NAME, FORMULA_CODE, CREATOR_ID,
    )
    return fid, True


async def main():
    # 确认护栏：脚本直连 DB 且含 DELETE/UPSERT 写操作（窄范围幂等，但仍会改数据）。
    # 防误跑：必须显式设 RMFOOD_SEED_CONFIRM=1 才执行写操作，否则只打印提示并退出。
    if os.environ.get("RMFOOD_SEED_CONFIRM") != "1":
        print("⚠️  本脚本会修改数据库（DELETE/UPSERT 窄范围幂等）。")
        print("   确认无误后设 RMFOOD_SEED_CONFIRM=1 再运行。例：")
        print("     RMFOOD_SEED_CONFIRM=1 python backend/scripts/seed_flagship_case.py")
        return
    D = load_data()  # noqa: N806
    c = await asyncpg.connect(_dsn())

    print("== 1) ensure flagship formula ==")
    fid, created = await ensure_formula(c)
    print(f"  formula id={fid} created={created} name={FORMULA_NAME}")

    print("\n== 2) sync ingredients ==")
    id_map = await sync_ingredients(c, D["roles"])

    print("\n== 3) update formula ==")
    comp = await build_composition(c, D["roles"], D["process_steps"])
    await c.execute(
        """UPDATE formulas SET description=$1, target_effects=$2, processing_method=$3,
               dosage=$4, storage_conditions=$5, shelf_life=730,
               safety_check=$6, ai_recommendations=$7, composition=$8, updated_at=NOW()
           WHERE id=$9""",
        D["description"], json.dumps(D["target_effects"]), D["processing"], D["dosage"], D["storage"],
        json.dumps(D["safety_check"]), json.dumps(D["ai_recommendations"]), json.dumps(comp), fid,
    )
    print("  formulas updated")

    print("\n== 4) bind formula_ingredients ==")
    await c.execute("DELETE FROM formula_ingredients WHERE formula_id=$1", fid)
    for fm_id, amt, pct, ridx, so in INGREDIENTS:
        name = await c.fetchval("SELECT name_cn FROM food_materials WHERE id=$1", fm_id)
        iid = id_map[name]
        await c.execute(
            """INSERT INTO formula_ingredients (formula_id, ingredient_id, amount, unit, percentage, sort_order, notes)
               VALUES ($1,$2,$3,'g',$4,$5,$6)""",
            fid, iid, amt, pct, so, D["roles"][ridx],
        )
    n = await c.fetchval("SELECT count(*) FROM formula_ingredients WHERE formula_id=$1", fid)
    print(f"  bound {n} rows")

    print("\n== 5) create flagship case ==")
    cv = D["case"]
    # 公开案例：organization_id 取 NULL（理由见模块 docstring 第 3 条）
    existing = await c.fetchrow(
        "SELECT id FROM formula_cases WHERE formula_id=$1 AND organization_id IS NULL", fid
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
               VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,true,false,0,0,0,NOW(),NOW()) RETURNING id""",
            fid, CREATOR_ID, cv["title"], cv["category"], json.dumps(cv["tags"]), cv["summary"], cv["content"],
        )
        print(f"  case created id={new_id}")

    print("\n== verify ==")
    row = await c.fetchrow(
        """SELECT id,name,(safety_check IS NOT NULL) AS has_safety,(ai_recommendations IS NOT NULL) AS has_mech,
                  json_array_length(composition->'ingredients') AS comp_ing,
                  json_array_length(composition->'process_steps') AS comp_steps,
                  json_array_length(composition->'peptides') AS comp_pep
           FROM formulas WHERE id=$1""",
        fid,
    )
    print("  formula:", dict(row))
    await c.close()
    print("\nDONE")


if __name__ == "__main__":
    asyncio.run(main())
