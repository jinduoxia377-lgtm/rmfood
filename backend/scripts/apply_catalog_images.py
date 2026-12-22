"""给 60 条辞条补/对齐图片字段（catalogItemImageUrl / catalogItemHeroImageUrl）。

数据源：reports/peptides/images/entries.json 的 stem（品名）与 frontend/public/peptides/
下的实际文件。只改这两个字段，不新增任何事实；写盘前做「round-trip 逐字节一致」守卫，
避免 json.dumps 产生整篇 diff。

字段顺序遵循 types/catalog.ts 的契约：imageUrl / heroImageUrl 紧跟 catalogItemSource。

用法：
  python backend/scripts/apply_catalog_images.py            # 预览
  python backend/scripts/apply_catalog_images.py --apply    # 写入
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/src/knowledge/peptide-catalog.json"
ENTRIES = ROOT / "reports/peptides/images/entries.json"
PUBLIC = ROOT / "frontend/public/peptides"

IMAGE_KEYS = ("catalogItemImageUrl", "catalogItemHeroImageUrl")


def reorder(item: dict, stem: str) -> dict:
    out: dict = {}
    for key, value in item.items():
        if key in IMAGE_KEYS:
            continue
        out[key] = value
        if key == "catalogItemSource":
            out["catalogItemImageUrl"] = f"/peptides/{stem}_1x1.webp"
            out["catalogItemHeroImageUrl"] = f"/peptides/{stem}_4x3.webp"
    if "catalogItemImageUrl" not in out:
        out["catalogItemImageUrl"] = f"/peptides/{stem}_1x1.webp"
        out["catalogItemHeroImageUrl"] = f"/peptides/{stem}_4x3.webp"
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()

    text = CATALOG.read_text(encoding="utf-8")
    data = json.loads(text)
    roundtrip = json.dumps(data, ensure_ascii=False, indent=2) + ("\n" if text.endswith("\n") else "")
    if roundtrip != text:
        print("格式化与原文件不一致，中止以免产生整篇 diff", file=sys.stderr)
        return 1

    stems = {e["code"]: e["stem"] for e in json.loads(ENTRIES.read_text(encoding="utf-8"))["entries"]}
    changed = []
    missing = []
    for category in data["catalogCategories"]:
        new_items = []
        for item in category["catalogCategoryItems"]:
            code = item["catalogItemId"]
            stem = stems.get(code)
            if not stem:
                new_items.append(item)
                continue
            for suffix in ("1x1", "4x3"):
                if not (PUBLIC / f"{stem}_{suffix}.webp").exists():
                    missing.append(f"{code}: {stem}_{suffix}.webp")
            new_item = reorder(item, stem)
            if new_item.get("catalogItemImageUrl") != item.get("catalogItemImageUrl") or new_item.get(
                "catalogItemHeroImageUrl"
            ) != item.get("catalogItemHeroImageUrl"):
                changed.append({"code": code, "name": item["catalogItemName"], "stem": stem})
            new_items.append(new_item)
        category["catalogCategoryItems"] = new_items

    print(json.dumps({"changed": len(changed), "missing": missing[:20]}, ensure_ascii=False, indent=2))
    if missing:
        print("存在缺图，先补齐再写目录", file=sys.stderr)
        return 1
    if not args.apply:
        print("（预览模式，未写目录；加 --apply 生效）")
        return 0

    CATALOG.write_text(json.dumps(data, ensure_ascii=False, indent=2) + ("\n" if text.endswith("\n") else ""), encoding="utf-8")
    print(f"已写入 {len(changed)} 条")
    return 0


if __name__ == "__main__":
    sys.exit(main())
