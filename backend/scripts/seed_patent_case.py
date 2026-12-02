# -*- coding: utf-8 -*-
"""Idempotent seed for patent CN113142574A into RMFOODFP.

Writes:
  1) upsert 23 herbs into ingredients (global org=NULL); 20 matched from
     food_materials (source='food_materials'), ren shen kept with
     is_food_homology=false (platform marks it non-homology), gan jiang and
     chen pi inserted with source='patent_only' (no food_materials match).
  2) insert-or-update formula (status='draft', org=1601, creator=1) with
     description/target_effects/processing_method(SOP)/dosage/storage/
     safety_check/ai_recommendations/composition (23 ingredients + 5 SOP steps,
     peptides=[]).
  3) re-bind formula_ingredients rows (real ingredient ids, amount=weight
     parts, unit='weight parts', percentage=parts/263.5*100, notes=role).
  4) create-or-update formula_case (is_featured=true, generated_by_ai=false).

All Chinese text lives in seed_patent_case_data.json to avoid encoding damage;
this source file uses ASCII-only comments and string literals.
"""
import asyncio
import json
import logging
import os
import sys

import asyncpg

# Make `app` importable when the script is run from any cwd (e.g. the dynamic
# safety_check_builder service lives under backend/app/services/formula/).
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
ORG_ID = 1601
CREATOR_ID = 1
TOTAL_PARTS = 263.5
NAME_MARKER = "CN113142574A"
# FormulaResponse.code is a required str; a NULL code makes GET /formulas/{id} return 500.
FORMULA_CODE = "RMF-20261129-0001"
HERE = os.path.dirname(os.path.abspath(__file__))

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("seed_patent_case")

# Dynamic safety_check service (colleague-built). Guarded import: if the module
# is not present yet we fall back to the static JSON safety_check (see
# apply_dynamic_safety_check) rather than crashing the whole seed.
try:
    from app.services.formula.safety_check_builder import build_safety_check
    BUILDER_AVAILABLE = True
except Exception as _e:  # pragma: no cover - depends on colleague's module
    build_safety_check = None
    BUILDER_AVAILABLE = False
    log.warning("safety_check_builder unavailable (%s); will use static fallback", _e)


def load_data():
    with open(os.path.join(HERE, "seed_patent_case_data.json"), encoding="utf-8") as f:
        return json.load(f)


def pct(amount):
    return round(amount / TOTAL_PARTS * 100, 2)


async def sync_ingredients(c, D):
    """Upsert each ingredient row and return name -> ingredient_id map.

    Matched (food_material_id present): pull authoritative fields from
    food_materials. Unmatched (gan jiang, chen pi): insert/update with
    source='patent_only' and is_food_homology=false.
    """
    id_map = {}
    matched_ids = [i["food_material_id"] for i in D["ingredients"] if i["food_material_id"]]
    fm_rows = await c.fetch("SELECT * FROM food_materials WHERE id = ANY($1)", matched_ids)
    fm_by_id = {r["id"]: dict(r) for r in fm_rows}

    for item in D["ingredients"]:
        name = item["name"]
        fm = fm_by_id.get(item["food_material_id"]) if item["food_material_id"] else None
        if fm is not None:
            homology = bool(fm["food_homology"])
            cat = fm["category"]
            src = "food_materials"
        else:
            homology = False
            cat = None
            src = "patent_only"

        existing = await c.fetchrow(
            "SELECT id FROM ingredients WHERE name=$1 OR name_cn=$1", name
        )
        if existing:
            iid = existing["id"]
            await c.execute(
                """UPDATE ingredients SET name=$1, name_cn=$1, category=$2,
                       is_food_homology=$3, source=$4, updated_at=NOW() WHERE id=$5""",
                name, cat, homology, src, iid,
            )
        else:
            iid = await c.fetchval(
                """INSERT INTO ingredients (name, name_cn, category, is_food_homology,
                       source, organization_id, created_at, updated_at)
                   VALUES ($1,$1,$2,$3,$4,NULL,NOW(),NOW()) RETURNING id""",
                name, cat, homology, src,
            )
        id_map[name] = iid
        tag = "matched" if fm is not None else "patent_only"
        print(f"  ingredient {name}: id={iid} src={src} food_homology={homology} ({tag})")
    return id_map


# All 23 herbs match a food_material (gan jiang -> 姜 fm69, chen pi -> 橘皮 fm76
# via alias). Ren shen matches fm19 but food_homology=false + regulatory_status
# 待审 -> compliance review (NOT a dose-limit issue; its amount 4 is within 3~15).
NON_HOMOLOGY_REVIEW = {"人参"}


def dose_check(name, amount, fm):
    """Honest dose_check tag.

    weight parts are a concentrated recipe ratio, not daily gram intake, so
    even amounts within safe_dose_max are flagged as 'ratio_not_daily_dose';
    amounts above safe_dose_max are 'above_safe_dose_max'. Ren shen is flagged
    'non_homology_compliance_review' (platform marks food_homology=false and
    regulatory_status=待审) — its amount (4) is within safe_dose_max (15), the
    concern is homology/regulatory status, NOT dose.
    """
    if fm is None:
        return "not_in_platform"
    if name in NON_HOMOLOGY_REVIEW:
        return "non_homology_compliance_review"
    if amount > fm["safe_dose_max"]:
        return "above_safe_dose_max"
    return "ratio_not_daily_dose"


async def build_composition_async(c, D):
    """Build composition JSON: per-ingredient platform_data from food_materials."""
    ingredients = []
    matched_ids = [i["food_material_id"] for i in D["ingredients"] if i["food_material_id"]]
    fm_rows = await c.fetch("SELECT * FROM food_materials WHERE id = ANY($1)", matched_ids)
    fm_by_id = {r["id"]: dict(r) for r in fm_rows}
    for item in D["ingredients"]:
        name = item["name"]
        fm = fm_by_id.get(item["food_material_id"]) if item["food_material_id"] else None
        platform = {"source": "patent CN113142574A"}
        if fm is not None:
            platform.update({
                "matched_name": fm["name_cn"],
                "food_material_id": fm["id"],
                "food_homology": bool(fm["food_homology"]),
                "safe_dose_range": {"min": fm["safe_dose_min"], "max": fm["safe_dose_max"]},
                "max_daily_intake": fm["max_daily_intake"],
                "toxicity_class": fm["toxicity_class"],
                "regulatory_status": fm["regulatory_status"],
            })
        else:
            platform.update({
                "matched_name": None,
                "food_material_id": None,
                "food_homology": False,
            })
        platform["dose_check"] = dose_check(name, item["amount"], fm)
        ingredients.append({
            "name": name,
            "role": item["role"],
            "amount_parts": item["amount"],
            "percentage": pct(item["amount"]),
            "platform_data": platform,
        })
    return {
        "ingredients": ingredients,
        "process_steps": D["process_steps"]["steps"],
        "peptides": [],
    }


async def build_composition(c, D):
    """Build composition JSON; fetch food_materials to apply honest dose_check.

    weight parts are a concentrated recipe ratio (total 263.5), NOT daily gram
    intake, so each ingredient gets a platform_data block with the matched
    food_material fields and an honest dose_check tag from dose_check().
    """
    matched_ids = [i["food_material_id"] for i in D["ingredients"] if i["food_material_id"]]
    fm_rows = await c.fetch("SELECT * FROM food_materials WHERE id = ANY($1)", matched_ids)
    fm_by_id = {r["id"]: dict(r) for r in fm_rows}

    ingredients = []
    for item in D["ingredients"]:
        name = item["name"]
        fmid = item["food_material_id"]
        fm = fm_by_id.get(fmid) if fmid else None
        if fm is not None:
            platform = {
                "matched_name": name,
                "food_material_id": fmid,
                "food_homology": bool(fm["food_homology"]),
                "safe_dose_range": {"min_g": fm["safe_dose_min"], "max_g": fm["safe_dose_max"]},
                "max_daily_intake": fm["max_daily_intake"],
                "source": "patent CN113142574A + platform food_materials",
            }
        else:
            platform = {
                "matched_name": None,
                "food_material_id": None,
                "food_homology": False,
                "safe_dose_range": None,
                "max_daily_intake": None,
                "source": "patent CN113142574A only (not in platform food_materials)",
            }
        platform["dose_check"] = dose_check(name, item["amount"], fm)
        ingredients.append({
            "name": name,
            "role": item["role"],
            "amount_parts": item["amount"],
            "percentage": pct(item["amount"]),
            "platform_data": platform,
        })
    return {
        "ingredients": ingredients,
        "process_steps": D["process_steps"]["steps"],
        "peptides": [],
    }


async def upsert_formula(c, D):
    """Upsert the formula row, writing the STATIC JSON safety_check as a
    fallback placeholder. The authoritative value is (re)written by
    apply_dynamic_safety_check() after formula_ingredients are bound. If the
    dynamic builder is unavailable/raises, this fallback is what remains.
    """
    comp = await build_composition(c, D)
    f = D["formula"]
    existing = await c.fetchval(
        "SELECT id FROM formulas WHERE name=$1", f["name"]
    )
    if existing:
        fid = existing
        await c.execute(
            """UPDATE formulas SET description=$1, target_effects=$2,
                   processing_method=$3, dosage=$4, storage_conditions=$5,
                   shelf_life=$6, safety_check=$7, ai_recommendations=$8,
                   composition=$9, status=$10, organization_id=$11,
                   creator_id=$12, updated_at=NOW() WHERE id=$13""",
            D["description"], json.dumps(D["target_effects"]), D["processing"],
            D["dosage"], D["storage"], f["shelf_life"],
            json.dumps(D["safety_check"]), json.dumps(D["ai_recommendations"]),
            json.dumps(comp), f["status"], f["organization_id"], f["creator_id"], fid,
        )
        print(f"  formula updated id={fid}")
    else:
        fid = await c.fetchval(
            """INSERT INTO formulas (name, code, status, version, creator_id, organization_id,
                   description, target_effects, processing_method, dosage,
                   storage_conditions, shelf_life, safety_check, ai_recommendations,
                   composition, created_at, updated_at)
               VALUES ($1,$2,$3,1,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NOW(),NOW())
               RETURNING id""",
            f["name"], FORMULA_CODE, f["status"], f["creator_id"], f["organization_id"],
            D["description"], json.dumps(D["target_effects"]), D["processing"],
            D["dosage"], D["storage"], f["shelf_life"],
            json.dumps(D["safety_check"]), json.dumps(D["ai_recommendations"]),
            json.dumps(comp),
        )
        print(f"  formula created id={fid}")
    return fid


async def bind_formula_ingredients(c, D, fid, id_map):
    await c.execute("DELETE FROM formula_ingredients WHERE formula_id=$1", fid)
    for item in D["ingredients"]:
        iid = id_map[item["name"]]
        # notes 列承载 role（formula_module 把 role 落 notes，见 :839-840）。
        # 只存纯 role（君/臣/佐/使），供前端 i18n 本地化；溯源信息（patent CN113142574A、
        # weight parts）已在 formula.name / per_ingredient.source / safety_check.platform.source
        # / unit 独立存储，不冗余拼入 role 列（否则前端渲染 role 会漏英文硬编码串）。
        note = item["role"]
        await c.execute(
            """INSERT INTO formula_ingredients (formula_id, ingredient_id, amount, unit,
                   percentage, sort_order, notes)
               VALUES ($1,$2,$3,$4,$5,$6,$7)""",
            fid, iid, item["amount"], "weight parts", pct(item["amount"]),
            item["sort_order"], note,
        )
    n = await c.fetchval("SELECT count(*) FROM formula_ingredients WHERE formula_id=$1", fid)
    print(f"  bound {n} rows")


async def apply_dynamic_safety_check(c, D, fid):
    """Compute formulas.safety_check via build_safety_check(conn, formula_id).

    Dynamic result supplies passed/data_sufficient/summary/warnings/
    per_ingredient/generated_by; the hand-authored JSON `contraindications`
    (a static declaration, not a provenance conclusion) is merged into the
    dynamic dict's `contraindications` field. Falls back to the static JSON
    safety_check (already written by upsert_formula) on any error.
    """
    static = D["safety_check"]
    contraindications = static.get("contraindications", [])
    if not BUILDER_AVAILABLE:
        print("  [fallback] safety_check_builder not importable -> keeping static JSON safety_check")
        return "fallback_static"
    try:
        dyn = await build_safety_check(c, fid)
        merged = {
            "passed": dyn.get("passed"),
            "data_sufficient": dyn.get("data_sufficient"),
            "summary": dyn.get("summary"),
            "warnings": dyn.get("warnings", []),
            "per_ingredient": dyn.get("per_ingredient", []),
            "generated_by": dyn.get("generated_by", "safety_check_builder"),
            "contraindications": contraindications,
        }
        await c.execute(
            "UPDATE formulas SET safety_check=$1, updated_at=NOW() WHERE id=$2",
            json.dumps(merged, ensure_ascii=False), fid,
        )
        print(f"  [dynamic] safety_check built by {merged['generated_by']} "
              f"passed={merged['passed']} data_sufficient={merged['data_sufficient']} "
              f"warnings={len(merged['warnings'])} per_ingredient={len(merged['per_ingredient'])} "
              f"contraindications={len(contraindications)}")
        return "dynamic"
    except Exception as e:
        log.warning("build_safety_check failed (%s); falling back to static JSON safety_check", e)
        print(f"  [fallback] build_safety_check raised {type(e).__name__}: {e} -> keeping static JSON")
        return "fallback_static"


async def upsert_case(c, D, fid):
    cv = D["case"]
    existing = await c.fetchrow(
        "SELECT id FROM formula_cases WHERE formula_id=$1 AND organization_id=$2",
        fid, ORG_ID,
    )
    if existing:
        await c.execute(
            """UPDATE formula_cases SET title=$1, category=$2, tags=$3, summary=$4,
                   content=$5, is_featured=true, generated_by_ai=false, updated_at=NOW()
               WHERE id=$6""",
            cv["title"], cv["category"], json.dumps(cv["tags"]), cv["summary"],
            cv["content"], existing["id"],
        )
        print(f"  case updated id={existing['id']}")
        return existing["id"]
    new_id = await c.fetchval(
        """INSERT INTO formula_cases (formula_id, organization_id, created_by, title,
               category, tags, summary, content, is_featured, generated_by_ai,
               views, likes, bookmarks, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,false,0,0,0,NOW(),NOW()) RETURNING id""",
        fid, ORG_ID, CREATOR_ID, cv["title"], cv["category"], json.dumps(cv["tags"]),
        cv["summary"], cv["content"],
    )
    print(f"  case created id={new_id}")
    return new_id


async def main():
    # 确认护栏：脚本直连 DB 且含 DELETE/UPSERT 写操作（窄范围幂等，但仍会改数据）。
    # 防误跑：必须显式设 RMFOOD_SEED_CONFIRM=1 才执行写操作，否则只打印计划并退出。
    if os.environ.get("RMFOOD_SEED_CONFIRM") != "1":
        print("⚠️  本脚本会修改数据库（DELETE/UPSERT 窄范围幂等）。")
        print("   确认无误后设 RMFOOD_SEED_CONFIRM=1 再运行。例：")
        print("     RMFOOD_SEED_CONFIRM=1 python backend/scripts/seed_patent_case.py")
        return
    D = load_data()  # noqa: N806
    c = await asyncpg.connect(DSN)
    print("== 1) sync ingredients ==")
    id_map = await sync_ingredients(c, D)
    print("\n== 2) upsert formula ==")
    fid = await upsert_formula(c, D)
    print("\n== 3) bind formula_ingredients ==")
    await bind_formula_ingredients(c, D, fid, id_map)
    print("\n== 3b) dynamic safety_check ==")
    source = await apply_dynamic_safety_check(c, D, fid)
    print("\n== 4) upsert case ==")
    cid = await upsert_case(c, D, fid)
    print("\n== verify ==")
    row = await c.fetchrow(
        """SELECT id, name, status,
                  json_array_length(composition->'ingredients') AS comp_ing,
                  json_array_length(composition->'process_steps') AS comp_steps,
                  json_array_length(composition->'peptides') AS comp_pep,
                  (safety_check->>'passed') AS safety_passed,
                  (safety_check->>'generated_by') AS safety_generated_by,
                  (safety_check->>'data_sufficient') AS safety_data_sufficient,
                  json_array_length(safety_check->'per_ingredient') AS safety_per_ing,
                  json_array_length(safety_check->'contraindications') AS safety_contra
           FROM formulas WHERE id=$1""",
        fid,
    )
    print("  formula:", dict(row))
    print("  safety_check source:", source)
    ing = await c.fetch(
        """SELECT fi.sort_order, i.name, fi.amount, fi.percentage, fi.notes
           FROM formula_ingredients fi JOIN ingredients i ON i.id=fi.ingredient_id
           WHERE fi.formula_id=$1 ORDER BY fi.sort_order""",
        fid,
    )
    print(f"  bound ingredients ({len(ing)}):")
    for r in ing:
        print(f"    {r['sort_order']:>2} {r['name']:<5} amount={r['amount']:<5} pct={r['percentage']}")
    print("  case id:", cid)
    await c.close()
    print("\nDONE")


if __name__ == "__main__":
    asyncio.run(main())
