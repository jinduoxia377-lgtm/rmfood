"""食源多肽产品图资产一致性。

辞条页用 `frontend/public/peptides/<品名>_4x3.webp`（hero）与 `_1x1.webp`（列表卡），
原料库 `food_materials.image_url` 用 `backend/uploads/products/peptides/<产品>_1x1.webp`。
这些引用都是字符串，文件名写错时接口照样 200、页面只是一个空图框，所以在磁盘上对起来。

覆盖两类辞条：
- 厂商抓站的 11 个产品（源图 <产品>.png 归档 + 归一化 <产品>_{1x1,4x3}.webp）；
- 公开网络补采的其余辞条（<品名>_{1x1,4x3}.webp）。
以目录 JSON 的 imageUrl 为准逐条校验，避免「JSON 写了但文件没生成」。
"""
from __future__ import annotations

import json
import pathlib

BACKEND = pathlib.Path(__file__).resolve().parents[2]
MEDIA_DIR = BACKEND / "uploads/products/peptides"
WEB_DIR = BACKEND.parent / "frontend/public/peptides"
CATALOG = BACKEND.parent / "frontend/src/knowledge/peptide-catalog.json"

# 抓站得到的 11 个产品原图（斜摆、未归一化），页面图必须另起名字
SOURCE_NAMES = [
    "人参低聚肽粉",
    "核桃低聚肽粉",
    "海参肽粉",
    "燕麦肽粉",
    "牡蛎肽粉",
    "牦牛骨胶原蛋白肽粉",
    "牦牛骨髓肽粉",
    "白蛋白肽粉",
    "藜麦米低聚肽粉",
    "鲜牛骨胶原蛋白肽粉",
    "黄芪肽粉",
]


def catalog_items() -> list[dict]:
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    return [item for category in data["catalogCategories"] for item in category["catalogCategoryItems"]]


def test_source_images_are_still_there():
    """归一化图不得覆盖原图：原图还要留作归档。"""
    for name in SOURCE_NAMES:
        assert (MEDIA_DIR / f"{name}.png").is_file(), f"源图丢失：{name}.png"


def test_page_assets_exist_for_every_product():
    for name in SOURCE_NAMES:
        for aspect in ("4x3", "1x1"):
            path = WEB_DIR / f"{name}_{aspect}.webp"
            assert path.is_file(), f"缺页面图：{path.name}"
            assert path.stat().st_size > 1000, f"页面图疑似空文件：{path.name}"


def test_db_media_assets_exist_for_every_product():
    for name in SOURCE_NAMES:
        path = MEDIA_DIR / f"{name}_1x1.webp"
        assert path.is_file(), f"缺原料库图：{path.name}"


def test_every_catalog_item_references_existing_assets():
    """目录 60 条辞条：1:1 与 4:3 页面图都要真实存在，且同一品名成对。"""
    items = catalog_items()
    assert len(items) == 60, f"辞条数应为 60，实际 {len(items)}"
    for item in items:
        card = item.get("catalogItemImageUrl")
        hero = item.get("catalogItemHeroImageUrl")
        assert card, f"{item['catalogItemId']} 缺 1:1 图"
        assert hero, f"{item['catalogItemId']} 缺 4:3 图"
        card_name = card.rsplit("/", 1)[-1]
        hero_name = hero.rsplit("/", 1)[-1]
        assert card_name.endswith("_1x1.webp"), f"{item['catalogItemId']} 1:1 命名不合规：{card_name}"
        assert hero_name.endswith("_4x3.webp"), f"{item['catalogItemId']} 4:3 命名不合规：{hero_name}"
        assert card_name[: -len("_1x1.webp")] == hero_name[: -len("_4x3.webp")], (
            f"{item['catalogItemId']} 两个画幅品名不一致：{card_name} / {hero_name}"
        )
        for name in (card_name, hero_name):
            path = WEB_DIR / name
            assert path.is_file(), f"缺页面图：{name}"
            assert path.stat().st_size > 1000, f"页面图疑似空文件：{name}"
        assert (MEDIA_DIR / card_name).is_file(), f"缺原料库图：{card_name}"


def test_page_assets_never_shadow_source_names():
    """页面图与源图不能同名，否则构建产物会盖掉归档原图。"""
    source_stems = {f"{name}.png" for name in SOURCE_NAMES}
    web_names = {p.name for p in WEB_DIR.glob("*")}
    assert not (web_names & source_stems), f"页面图与源图重名：{web_names & source_stems}"
