"""把 11 个食源多肽产品的专业图回填到 `food_materials.image_url`。

之前抓站时 `image_url` 直接写了抓下来的原图（`/uploads/products/peptides/<产品>.png`）：
斜摆、未归一化、和页面用的是两套东西。本脚本把数据库里的引用换成
`render_peptide_plate.py` 产出的 1:1 归一化图，落在后端媒体目录，这样
API、搜索、后台都能拿到同一张专业图，而不是只有前端页面用得上。

为什么是 1:1 而不是 4:3：`image_url` 的消费方是卡片缩略图（方形裁切），
4:3 进方框会被裁掉皿沿。辞条页 hero 那一路仍走 `/peptides/*_4x3.webp`。

用法：
    python backend/scripts/link_peptide_db_images.py            # 只看差异
    python backend/scripts/link_peptide_db_images.py --apply    # 写库
"""
from __future__ import annotations

import argparse
import asyncio
import json
import pathlib
import shutil
import sys

import asyncpg

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB_DIR = ROOT / "frontend/public/peptides"
MEDIA_DIR = ROOT / "backend/uploads/products/peptides"
MEDIA_URL_PREFIX = "/uploads/products/peptides"

DB = dict(host="localhost", port=5432, user="postgres", password="postgres", database="rmfood")
SOURCE = "chinayuanshengtai"


def targets() -> list[tuple[str, pathlib.Path]]:
    return sorted((p.stem.removesuffix("_1x1"), p) for p in WEB_DIR.glob("*_1x1.webp"))


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="真正写库（默认只打印差异）")
    args = ap.parse_args()

    items = targets()
    if len(items) != 11:
        print(f"预期 11 个产品图，实际 {len(items)}", file=sys.stderr)
        return 1

    conn = await asyncpg.connect(**DB)
    try:
        rows = await conn.fetch(
            "select id, name_cn, image_url from food_materials where source_db = $1 order by id",
            SOURCE,
        )
        by_name = {r["name_cn"]: r for r in rows}
        changes = []
        for name, src in items:
            row = by_name.get(name)
            if row is None:
                print(f"库里没有这一行：{name}", file=sys.stderr)
                return 1
            url = f"{MEDIA_URL_PREFIX}/{src.name}"
            if row["image_url"] != url:
                changes.append({"id": row["id"], "name": name, "from": row["image_url"], "to": url})

        print(
            json.dumps(
                {"rows": len(rows), "products": len(items), "pending": len(changes), "apply": args.apply},
                ensure_ascii=False,
            )
        )
        for c in changes:
            print(f"  {c['id']:>3} {c['name']:<12} {c['from']}  ->  {c['to']}")

        if not args.apply:
            print("\n（预览模式，未改动数据库；加 --apply 生效）")
            return 0

        MEDIA_DIR.mkdir(parents=True, exist_ok=True)
        for name, src in items:
            shutil.copy2(src, MEDIA_DIR / src.name)

        async with conn.transaction():
            for c in changes:
                await conn.execute(
                    "update food_materials set image_url = $1, updated_at = now() where id = $2",
                    c["to"],
                    c["id"],
                )

        # 回读校验：引用必须指向真实存在的文件
        after = await conn.fetch(
            "select id, name_cn, image_url from food_materials where source_db = $1 order by id", SOURCE
        )
        missing = [r["image_url"] for r in after if not (MEDIA_DIR / pathlib.Path(r["image_url"]).name).exists()]
        print(json.dumps({"applied": len(changes), "broken": missing}, ensure_ascii=False))
        return 1 if missing else 0
    finally:
        await conn.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
