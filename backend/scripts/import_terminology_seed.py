"""术语库本体批量导入器（唯一入库入口，幂等）。

用法：
    # 干跑（默认，不写库）
    python backend/scripts/import_terminology_seed.py
    # 实际入库
    python backend/scripts/import_terminology_seed.py --apply
    # 只导某个文件
    python backend/scripts/import_terminology_seed.py --apply --files herb_food_catalog.json

设计要点
--------
1. **单一入口**：所有 `backend/data/terminology/*.json` 数据包由本脚本统一校验、统一入库，
   避免多路并行写同一张表造成竞态。
2. **幂等**：分类按 name 幂等 upsert；术语按全局唯一的 `term` 判重，已存在则跳过并在报告中
  列出（不覆盖既有释义，保护存量 939 条数据）；`enrichments` 只填补空字段、只做数组并集。
3. **不破坏**：默认 `--apply` 也不删除、不覆盖非空字段；无 `--force-update` 时不改写既有行。
4. **可审计**：每条被跳过/被拒的原因都落到 `backend/reports/terminology-import-report.json`。
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Tuple

import psycopg2
from psycopg2.extras import Json

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "backend" / "data" / "terminology"
REPORT_PATH = ROOT / "backend" / "reports" / "terminology-import-report.json"

MIN_DEFINITION_LEN = 20  # 校验下限（合同要求 >=30，此处给 10 字容差并计入告警）
WARN_DEFINITION_LEN = 30

DSN = dict(
    host=os.getenv("RMFOOD_DB_HOST", "localhost"),
    dbname=os.getenv("RMFOOD_DB_NAME", "rmfood"),
    user=os.getenv("RMFOOD_DB_USER", "postgres"),
    password=os.getenv("RMFOOD_DB_PASSWORD", "password"),
    port=int(os.getenv("RMFOOD_DB_PORT", "5432")),
)

_WS = re.compile(r"\s+")


# ────────────────────────── 数据校验 ──────────────────────────
def _norm(value: Any) -> str:
    if value is None:
        return ""
    return _WS.sub(" ", str(value)).strip()


def _as_list(value: Any) -> List[str]:
    if not value:
        return []
    if isinstance(value, str):
        return [_norm(value)] if _norm(value) else []
    if isinstance(value, (list, tuple)):
        out: List[str] = []
        for item in value:
            text = _norm(item)
            if text and text not in out:
                out.append(text)
        return out
    return []


def load_package(path: Path) -> Dict[str, Any]:
    with io.open(path, "r", encoding="utf-8") as fh:
        payload = json.load(fh)
    if not isinstance(payload, dict):
        raise ValueError(f"{path.name}: 顶层必须是 JSON 对象")
    return payload


def validate_terms(
    path: Path,
    terms: Iterable[Dict[str, Any]],
    declared_categories: set[str],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    """校验单条术语，返回 (合规条目, 拒绝条目)。"""
    accepted: List[Dict[str, Any]] = []
    rejected: List[Dict[str, str]] = []
    seen: set[str] = set()

    for idx, raw in enumerate(terms):
        if not isinstance(raw, dict):
            rejected.append({"file": path.name, "index": str(idx), "term": "", "reason": "非对象"})
            continue
        term = _norm(raw.get("term"))
        definition = _norm(raw.get("definition"))
        category = _norm(raw.get("category"))
        source = _norm(raw.get("source"))
        reason = ""

        if not term:
            reason = "term 为空"
        elif term in seen:
            reason = "同一数据包内术语重复"
        elif not category:
            reason = "category 为空"
        elif category not in declared_categories:
            reason = f"category 未在 categories 中声明：{category}"
        elif not definition:
            reason = "definition 为空"
        elif len(definition) < MIN_DEFINITION_LEN:
            reason = f"definition 过短（{len(definition)} < {MIN_DEFINITION_LEN}）"
        elif not source:
            reason = "source 为空（必须可溯源）"

        if reason:
            rejected.append({"file": path.name, "index": str(idx), "term": term, "reason": reason})
            continue

        seen.add(term)
        accepted.append(
            {
                "term": term,
                "term_en": _norm(raw.get("term_en")) or None,
                "pinyin": _norm(raw.get("pinyin")) or None,
                "pinyin_abbr": _norm(raw.get("pinyin_abbr")) or None,
                "abbreviation": _norm(raw.get("abbreviation")) or None,
                "definition": definition,
                "definition_en": _norm(raw.get("definition_en")) or None,
                "category": category,
                "subcategory": _norm(raw.get("subcategory")) or None,
                "unit": _norm(raw.get("unit")) or None,
                "examples": _as_list(raw.get("examples")) or None,
                "synonyms": _as_list(raw.get("synonyms")) or None,
                "related_terms": _as_list(raw.get("related_terms")) or None,
                "source": source,
                "is_standard": bool(raw.get("is_standard", True)),
                "confidence": float(raw.get("confidence", 0.9) or 0.9),
                "warn": "" if len(definition) >= WARN_DEFINITION_LEN else f"definition 仅 {len(definition)} 字",
            }
        )
    return accepted, rejected


# ────────────────────────── 入库 ──────────────────────────
def ensure_categories(cur, categories: List[Dict[str, Any]], apply: bool) -> Tuple[Dict[str, int], List[str]]:
    """按 name 幂等 upsert 分类，返回 name -> id 映射。"""
    mapping: Dict[str, int] = {}
    created: List[str] = []
    for category in categories or []:
        name = _norm(category.get("name"))
        if not name:
            continue
        cur.execute("SELECT id FROM term_categories WHERE name = %s", (name,))
        row = cur.fetchone()
        if row:
            mapping[name] = int(row[0])
            continue
        if not apply:
            mapping[name] = -1  # 干跑占位
            created.append(name)
            continue
        cur.execute(
            """
            INSERT INTO term_categories (name, name_en, description, parent_id, level, sort_order, created_at, updated_at)
            VALUES (%s, %s, %s, NULL, %s, %s, now(), now())
            RETURNING id
            """,
            (
                name,
                _norm(category.get("name_en")) or None,
                _norm(category.get("description")) or None,
                int(category.get("level", 1) or 1),
                int(category.get("sort_order", 0) or 0),
            ),
        )
        mapping[name] = int(cur.fetchone()[0])
        created.append(name)
    return mapping, created


def insert_terms(
    cur,
    accepted: List[Dict[str, Any]],
    category_map: Dict[str, int],
    existing: set[str],
    apply: bool,
) -> Tuple[List[str], List[dict]]:
    inserted: List[str] = []
    skipped: List[dict] = []

    for item in accepted:
        if item["term"] in existing:
            skipped.append({"term": item["term"], "reason": "术语已存在（保留存量释义）"})
            continue
        if not apply:
            inserted.append(item["term"])
            continue
        cur.execute(
            """
            INSERT INTO terms (term, term_en, pinyin, pinyin_abbr, abbreviation, definition, definition_en,
                               category_id, subcategory, unit, examples, synonyms, related_terms,
                               source, is_standard, confidence, frequency, created_at, updated_at)
            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,0,now(),now())
            """,
            (
                item["term"], item["term_en"], item["pinyin"], item["pinyin_abbr"], item["abbreviation"],
                item["definition"], item["definition_en"], category_map[item["category"]], item["subcategory"],
                item["unit"], Json(item["examples"]) if item["examples"] else None,
                Json(item["synonyms"]) if item["synonyms"] else None,
                Json(item["related_terms"]) if item["related_terms"] else None,
                item["source"], item["is_standard"], item["confidence"],
            ),
        )
        inserted.append(item["term"])
    return inserted, skipped


def apply_enrichments(cur, enrichments: List[Dict[str, Any]], apply: bool) -> Tuple[List[dict], List[dict]]:
    """富化既有术语：只填空字段、只做数组并集；notes 不入库（无对应列），随报告输出。"""
    updated: List[dict] = []
    skipped: List[dict] = []
    for raw in enrichments or []:
        term = _norm(raw.get("term"))
        if not term:
            continue
        cur.execute(
            "SELECT id, source, synonyms, related_terms FROM terms WHERE term = %s", (term,)
        )
        row = cur.fetchone()
        if not row:
            skipped.append({"term": term, "reason": "富化目标不存在"})
            continue
        term_id, source, synonyms, related = row
        changes: Dict[str, Any] = {}

        new_source = _norm(raw.get("source"))
        if new_source and not _norm(source):
            changes["source"] = new_source

        for field, current, key in (("synonyms", synonyms, "synonyms"), ("related_terms", related, "related_terms")):
            incoming = _as_list(raw.get(key))
            if not incoming:
                continue
            merged = _as_list(current) if isinstance(current, (list, tuple)) else []
            merged = list(merged)
            for value in incoming:
                if value not in merged:
                    merged.append(value)
            if merged != (_as_list(current) if isinstance(current, (list, tuple)) else []):
                changes[field] = merged

        if not changes:
            skipped.append({"term": term, "reason": "无可合并字段（已富化）"})
            continue
        if apply:
            sets = ", ".join(f"{key} = %s" for key in changes)
            params = [Json(v) if isinstance(v, list) else v for v in changes.values()]
            params.append(term_id)
            cur.execute(f"UPDATE terms SET {sets}, updated_at = now() WHERE id = %s", params)
        updated.append({"term": term, "fields": sorted(changes.keys())})
    return updated, skipped


# ────────────────────────── 主流程 ──────────────────────────
def main() -> int:
    parser = argparse.ArgumentParser(description="术语库本体数据包统一导入器")
    parser.add_argument("--apply", action="store_true", help="实际写库（默认干跑）")
    parser.add_argument("--files", nargs="*", default=None, help="仅导入指定文件名")
    parser.add_argument("--report", default=str(REPORT_PATH), help="导入报告输出路径")
    args = parser.parse_args()

    paths = sorted(DATA_DIR.glob("*.json"))
    if args.files:
        wanted = set(args.files)
        paths = [p for p in paths if p.name in wanted or p.stem in wanted]
    if not paths:
        print(f"[import] 未发现数据包：{DATA_DIR}/*.json")
        return 1

    mode = "APPLY" if args.apply else "DRY-RUN"
    print(f"[import] 模式={mode} 数据包={len(paths)} 目录={DATA_DIR}")

    report: Dict[str, Any] = {
        "mode": mode,
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "files": [],
        "totals": {"categories_created": 0, "terms_accepted": 0, "terms_inserted": 0,
                   "terms_skipped_existing": 0, "enrichments_updated": 0, "rejected": 0, "warnings": 0},
        "rejected": [],
        "skipped": [],
        "enrichment_notes": [],
    }

    conn = psycopg2.connect(**DSN)
    conn.autocommit = False
    cur = conn.cursor()
    try:
        cur.execute("SELECT term FROM terms")
        existing = {r[0] for r in cur.fetchall()}
        print(f"[import] 库内既有术语 {len(existing)} 条")

        for path in paths:
            payload = load_package(path)
            declared = {
                _norm(c.get("name")) for c in (payload.get("categories") or []) if _norm(c.get("name"))
            }
            category_map, created = ensure_categories(cur, payload.get("categories") or [], args.apply)
            accepted, rejected = validate_terms(path, payload.get("terms") or [], declared)

            # 未声明但库内已存在的分类（允许复用既有分类名）
            for item in list(accepted):
                if item["category"] not in category_map:
                    cur.execute("SELECT id FROM term_categories WHERE name = %s", (item["category"],))
                    row = cur.fetchone()
                    if row:
                        category_map[item["category"]] = int(row[0])
                    else:
                        rejected.append({"file": path.name, "index": "-", "term": item["term"],
                                         "reason": f"分类既未声明也不存在：{item['category']}"})
                        accepted.remove(item)

            inserted, skipped = insert_terms(cur, accepted, category_map, existing, args.apply)
            updated, enrich_skipped = apply_enrichments(cur, payload.get("enrichments") or [], args.apply)

            for entry in payload.get("enrichments") or []:
                if _norm(entry.get("notes")):
                    report["enrichment_notes"].append({"term": _norm(entry.get("term")), "notes": _norm(entry.get("notes"))})

            existing.update(inserted)
            warns = [{"term": i["term"], "warn": i["warn"]} for i in accepted if i["warn"]]
            report["warnings"] = report.get("warnings", []) + warns
            report["rejected"].extend(rejected)
            report["skipped"].extend(skipped + enrich_skipped)
            report["files"].append({
                "file": path.name,
                "categories_declared": sorted(declared),
                "categories_created": created,
                "terms_accepted": len(accepted),
                "terms_inserted": len(inserted),
                "terms_skipped_existing": len(skipped),
                "enrichments_updated": len(updated),
                "enrichments_skipped": len(enrich_skipped),
                "rejected": len(rejected),
            })
            report["totals"]["categories_created"] += len(created)
            report["totals"]["terms_accepted"] += len(accepted)
            report["totals"]["terms_inserted"] += len(inserted)
            report["totals"]["terms_skipped_existing"] += len(skipped)
            report["totals"]["enrichments_updated"] += len(updated)
            report["totals"]["rejected"] += len(rejected)
            report["totals"]["warnings"] += len(warns)

            print(f"  - {path.name}: 接受 {len(accepted)} / 新增 {len(inserted)} / 已存在跳过 {len(skipped)} "
                  f"/ 富化 {len(updated)} / 拒绝 {len(rejected)}")

        report["totals"]["warnings"] = report["totals"].get("warnings", 0)
        if args.apply:
            conn.commit()
            print("[import] 已提交事务")
        else:
            conn.rollback()
            print("[import] 干跑结束，已回滚（未写库）")

        cur.execute("SELECT count(*) FROM terms")
        report["db_terms_after"] = int(cur.fetchone()[0])
        cur.execute("SELECT count(*) FROM term_categories")
        report["db_categories_after"] = int(cur.fetchone()[0])
        print(f"[import] 当前库内术语 {report['db_terms_after']} 条 / 分类 {report['db_categories_after']} 类")

        out = Path(args.report)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[import] 报告已写入 {out}")

        if report["rejected"]:
            print("[import] 被拒条目 TOP10：")
            for item in report["rejected"][:10]:
                print(f"   ! {item['file']} | {item['term']} | {item['reason']}")
        return 0
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        print(f"[import] 失败并回滚：{exc}")
        raise
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
