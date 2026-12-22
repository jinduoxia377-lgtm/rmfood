"""把 60 条辞条的图片映射落到后端数据库（peptide_catalog_images）。

数据源：
  reports/peptides/images/entries.json   辞条清单（编号/品名/分类/文件名基名）
  reports/peptides/images/picks/<编号>.json  公开网络选图（新条目）
  reports/peptides/products.json         厂商产品（既有 7 条辞条）的来源页

校验：
  - 每个 stem 的 1:1 / 4:3 页面图必须真实存在；
  - 1:1 页面图写入 backend/uploads/products/peptides/ 后必须存在；
  - 写入后回读校验，报告 broken。

用法：
  python backend/scripts/sync_peptide_catalog_images.py            # 预览
  python backend/scripts/sync_peptide_catalog_images.py --apply    # 写库
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import pathlib
import sys

import asyncpg

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = ROOT / "reports/peptides/images"
ENTRIES = BASE / "entries.json"
PICKS = BASE / "picks"
PRODUCTS = ROOT / "reports/peptides/products.json"
PUBLIC = ROOT / "frontend/public/peptides"
MEDIA = ROOT / "backend/uploads/products/peptides"

DB = dict(host="localhost", port=5432, user="postgres", password="postgres", database="rmfood")


def sha256(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build_rows() -> tuple[list[dict], list[str]]:
    spec = json.loads(ENTRIES.read_text(encoding="utf-8"))
    products = {p["name"]: p for p in json.loads(PRODUCTS.read_text(encoding="utf-8"))["products"]}
    rows: list[dict] = []
    problems: list[str] = []

    for entry in spec["entries"]:
        code, stem = entry["code"], entry["stem"]
        web_1x1 = PUBLIC / f"{stem}_1x1.webp"
        web_4x3 = PUBLIC / f"{stem}_4x3.webp"
        media_1x1 = MEDIA / f"{stem}_1x1.webp"
        missing = [str(p.relative_to(ROOT)) for p in (web_1x1, web_4x3, media_1x1) if not p.exists()]
        if missing:
            problems.append(f"{code} {entry['name']}: 缺文件 {missing}")
            continue

        pick_file = PICKS / f"{code}.json"
        pick = json.loads(pick_file.read_text(encoding="utf-8")) if pick_file.exists() else {}
        product = products.get(entry.get("existingProduct") or "")

        if pick:
            source_url = pick.get("url")
            source_title = pick.get("note") or pick.get("title")
            source_kind = pick.get("source_kind") or "web_product"
            render_mode = pick.get("mode")
        elif product:
            source_url = product.get("detail_url")
            source_title = product.get("title")
            source_kind = "vendor_product"
            render_mode = None
        else:
            source_url = None
            source_title = None
            source_kind = "web_product"
            render_mode = None

        rows.append(
            {
                "code": code,
                "name": entry["name"],
                "category": entry["categoryId"],
                "stem": stem,
                "image_1x1": f"/peptides/{stem}_1x1.webp",
                "image_4x3": f"/peptides/{stem}_4x3.webp",
                "source_url": source_url,
                "source_title": source_title,
                "source_kind": source_kind,
                "render_mode": render_mode,
                "sha256_1x1": sha256(web_1x1),
            }
        )
    return rows, problems


UPSERT = """
insert into peptide_catalog_images
    (catalog_item_code, catalog_item_name, category_id, stem,
     image_1x1_path, image_4x3_path, source_url, source_title,
     source_kind, render_mode, sha256_1x1, updated_at)
values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
on conflict (catalog_item_code) do update set
    catalog_item_name = excluded.catalog_item_name,
    category_id = excluded.category_id,
    stem = excluded.stem,
    image_1x1_path = excluded.image_1x1_path,
    image_4x3_path = excluded.image_4x3_path,
    source_url = excluded.source_url,
    source_title = excluded.source_title,
    source_kind = excluded.source_kind,
    render_mode = excluded.render_mode,
    sha256_1x1 = excluded.sha256_1x1,
    updated_at = now()
returning (xmax = 0) as inserted
"""


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="真正写库（默认只预览）")
    args = ap.parse_args()

    rows, problems = build_rows()
    print(json.dumps({"rows": len(rows), "problems": problems}, ensure_ascii=False, indent=2))
    if problems:
        print("存在缺文件，先修复再写库", file=sys.stderr)
        return 1
    if not args.apply:
        print("（预览模式，未写库；加 --apply 生效）")
        return 0

    conn = await asyncpg.connect(**DB)
    try:
        inserted = updated = 0
        async with conn.transaction():
            for r in rows:
                res = await conn.fetchrow(
                    UPSERT,
                    r["code"], r["name"], r["category"], r["stem"],
                    r["image_1x1"], r["image_4x3"], r["source_url"], r["source_title"],
                    r["source_kind"], r["render_mode"], r["sha256_1x1"],
                )
                if res["inserted"]:
                    inserted += 1
                else:
                    updated += 1

        # 回读校验：图片路径必须指向真实文件
        after = await conn.fetch("select catalog_item_code, image_1x1_path, image_4x3_path from peptide_catalog_images order by catalog_item_code")
        broken = [
            r["catalog_item_code"]
            for r in after
            if not (ROOT / "backend/uploads/products/peptides" / pathlib.Path(r["image_1x1_path"]).name).exists()
            or not (ROOT / "frontend/public/peptides" / pathlib.Path(r["image_4x3_path"]).name).exists()
        ]
        print(json.dumps({"inserted": inserted, "updated": updated, "total": len(after), "broken": broken}, ensure_ascii=False))
        return 1 if broken else 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
