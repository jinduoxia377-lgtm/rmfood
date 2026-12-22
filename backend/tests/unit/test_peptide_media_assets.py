"""食源多肽产品图资产一致性。

辞条页用 `frontend/public/peptides/<产品>_4x3.webp`，
原料库 `food_materials.image_url` 用 `backend/uploads/products/peptides/<产品>_1x1.webp`。
两处引用都是字符串，文件名写错时接口照样 200、页面只是一个空图框，
所以在磁盘上把它们对起来。
"""
from __future__ import annotations

import pathlib

BACKEND = pathlib.Path(__file__).resolve().parents[2]
MEDIA_DIR = BACKEND / "uploads/products/peptides"
WEB_DIR = BACKEND.parent / "frontend/public/peptides"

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


def test_page_assets_never_shadow_source_names():
    """页面图与源图不能同名，否则构建产物会盖掉归档原图。"""
    source_stems = {f"{name}.png" for name in SOURCE_NAMES}
    web_names = {p.name for p in WEB_DIR.glob("*")}
    assert not (web_names & source_stems), f"页面图与源图重名：{web_names & source_stems}"
