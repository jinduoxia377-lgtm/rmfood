"""给食源多肽目录条目补图位字段。

`catalogItemHeroImageUrl` → 4:3（辞条页 hero 320×240）
`catalogItemImageUrl`     → 1:1（列表卡 56×56 cover）

列表卡为什么可以只给 7 条挂图而不参差：`.catalog-card` 是 flex 行，缩略图
`flex-shrink:0` 56×56 挂在正文左侧，卡片高度由正文决定（标题+英文名+两行摘要+
标签+来源，远高于 56px），所以「有图/无图」不改变卡片高度。摘要 `line-clamp:2`
也固定了行数。已用 Playwright 实测 60 张卡高度全等（见 list_card_heights.json）。

只补「产品名 ↔ 辞条名」能一一对应的条目；辞条库里没有对应名称的产品不补，
宁可不显示图，也不把别的条目图挂上去。
"""
from __future__ import annotations

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/src/knowledge/peptide-catalog.json"
PUBLIC = ROOT / "frontend/public/peptides"

# 辞条编号 → 产品图（文件名即产品名，见 frontend/public/peptides/）
MAPPING = {
    "LP-22": "牡蛎肽粉",
    "LP-37": "海参肽粉",
    "LP-30": "牦牛骨胶原蛋白肽粉",
    "LP-45": "白蛋白肽粉",
    "LP-28": "燕麦肽粉",
    "LP-51": "人参低聚肽粉",
    "LP-49": "核桃低聚肽粉",
}


def main() -> int:
    text = CATALOG.read_text(encoding="utf-8")
    data = json.loads(text)

    # 格式化一致性检查：round-trip 必须与原文件逐字节相同，否则会产生整篇 diff
    roundtrip = json.dumps(data, ensure_ascii=False, indent=2) + ("\n" if text.endswith("\n") else "")
    if roundtrip != text:
        print("格式化与原文件不一致，中止以免产生整篇 diff", file=sys.stderr)
        return 1

    changed = []
    for category in data["catalogCategories"]:
        for item in category["catalogCategoryItems"]:
            product = MAPPING.get(item["catalogItemId"])
            if not product:
                continue
            hero = PUBLIC / f"{product}_4x3.webp"
            card = PUBLIC / f"{product}_1x1.webp"
            for path in (hero, card):
                if not path.exists():
                    print(f"缺图：{path}", file=sys.stderr)
                    return 1
            item["catalogItemHeroImageUrl"] = f"/peptides/{product}_4x3.webp"
            item["catalogItemImageUrl"] = f"/peptides/{product}_1x1.webp"
            changed.append({"code": item["catalogItemId"], "name": item["catalogItemName"], "product": product})

    CATALOG.write_text(json.dumps(data, ensure_ascii=False, indent=2) + ("\n" if text.endswith("\n") else ""), encoding="utf-8")
    print(json.dumps({"changed": changed}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
