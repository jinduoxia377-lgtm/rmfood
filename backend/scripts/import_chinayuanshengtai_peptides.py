#!/usr/bin/env python
"""把山西原生肽科技有限公司官网「产品中心」的食源活性多肽产品整理入库（food_materials）。

数据来源：
  https://chinayuanshengtai.com/product.html?id=0&c_id=3

输入（由采集环节产出，均为 UTF-8 JSON）：
  reports/peptides/products.json        产品详情页结构化文本（产品概述/属性/应用）
  reports/peptides/images_manifest.json 主图落盘清单（产品名/分类/本地路径/sha256）

写入规则（幂等，按 external_id = chinayuanshengtai:<product_id> 做 upsert）：
  - 图片统一存放 backend/uploads/products/peptides/<产品名称>.png
    image_url 写站内路径 /uploads/products/peptides/<产品名称>.png
    （后端 main.py 已 mount /uploads，前端 vite 与 nginx 均转发 /uploads/）
  - 产品名/图片/概述均逐条对齐源站；官网文案属厂商自述，
    故 effects / indications 留空，不把「产品应用」写成功效。
  - search_tokens_a..d 用与 API 相同的 jieba 管线生成，
    触发器 trg_food_materials_search_vector 据此构建 search_vector。

用法：
  python backend/scripts/import_chinayuanshengtai_peptides.py --dry-run
  python backend/scripts/import_chinayuanshengtai_peptides.py
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import importlib.util
import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = REPO_ROOT / "backend"
PRODUCTS_JSON = REPO_ROOT / "reports" / "peptides" / "products.json"
MANIFEST_JSON = REPO_ROOT / "reports" / "peptides" / "images_manifest.json"
IMAGE_REL_DIR = "backend/uploads/products/peptides"
IMAGE_URL_PREFIX = "/uploads/products/peptides"

SOURCE_DB = "chinayuanshengtai"
SOURCE_PAGE = "https://chinayuanshengtai.com/product.html?id=0&c_id=3"
MANUFACTURER = "山西原生肽科技有限公司"
WEBSITE = "https://chinayuanshengtai.com"

# 产品名 → 英文名（直译，仅用于展示；不改写产品语义）
NAME_EN: dict[str, str] = {
    "鲜牛骨胶原蛋白肽粉": "Fresh Bovine Bone Collagen Peptide Powder",
    "白蛋白肽粉": "Albumin Peptide Powder",
    "牦牛骨胶原蛋白肽粉": "Yak Bone Collagen Peptide Powder",
    "牦牛骨髓肽粉": "Yak Bone Marrow Peptide Powder",
    "牡蛎肽粉": "Oyster Peptide Powder",
    "海参肽粉": "Sea Cucumber Peptide Powder",
    "核桃低聚肽粉": "Walnut Oligopeptide Powder",
    "黄芪肽粉": "Astragalus Peptide Powder",
    "藜麦米低聚肽粉": "Quinoa Oligopeptide Powder",
    "人参低聚肽粉": "Ginseng Oligopeptide Powder",
    "燕麦肽粉": "Oat Peptide Powder",
}

# 产品名 → 别名（口语/通用名；用于中文召回，不含未经证实的商品名）
ALIASES: dict[str, list[str]] = {
    "鲜牛骨胶原蛋白肽粉": ["鲜牛骨胶原蛋白肽", "牛骨胶原蛋白肽粉", "鲜牛骨肽"],
    "白蛋白肽粉": ["白蛋白肽", "白蛋白低聚肽"],
    "牦牛骨胶原蛋白肽粉": ["牦牛骨胶原蛋白肽", "牦牛骨肽"],
    "牦牛骨髓肽粉": ["牦牛骨髓肽", "骨髓肽粉"],
    "牡蛎肽粉": ["牡蛎肽", "牡蛎低聚肽"],
    "海参肽粉": ["海参肽", "海参低聚肽"],
    "核桃低聚肽粉": ["核桃肽", "核桃低聚肽", "核桃肽粉"],
    "黄芪肽粉": ["黄芪肽", "黄芪低聚肽"],
    "藜麦米低聚肽粉": ["藜麦肽", "藜麦米肽", "藜麦低聚肽"],
    "人参低聚肽粉": ["人参肽", "人参低聚肽"],
    "燕麦肽粉": ["燕麦肽", "燕麦低聚肽"],
}

# 与已有文献级原料行的关系说明（避免被误读为同一实体被覆盖）
EXISTING_MATERIAL_NOTES: dict[str, str] = {
    "燕麦肽粉": "库内另有文献级原料行「燕麦肽」(id 170)，本行为厂商 SKU 级产品行，二者并存、来源不同。",
    "鲜牛骨胶原蛋白肽粉": "库内另有文献级原料行「牛骨胶原蛋白肽」(id 173)，本行为厂商 SKU 级产品行，二者并存、来源不同。",
}

REVIEW_NOTE_BASE = (
    "来源：{manufacturer}官网产品中心（{source_page}；详情页 {detail_url}），"
    "产品名/主图/概述逐条对齐源站，采集日期 {date}。"
    "官网文案为厂商自述（产品概述/属性/应用），未经独立文献或检测复核，"
    "故 effects/indications 留空，不将「产品应用」表述为功效。"
)


def load_dotenv_url() -> str:
    for candidate in (BACKEND_ROOT / ".env", REPO_ROOT / ".env"):
        if not candidate.exists():
            continue
        for line in candidate.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if line.startswith("DATABASE_URL="):
                url = line.split("=", 1)[1].strip().strip('"').strip("'")
                return url.replace("postgresql+asyncpg://", "postgresql://")
    raise SystemExit("未找到 DATABASE_URL（backend/.env 或 .env）")


def load_nlp():
    """直接按文件路径加载 chinese_nlp，绕开 app 包 __init__ 的重依赖。"""
    spec = importlib.util.spec_from_file_location(
        "dsh_chinese_nlp", BACKEND_ROOT / "app" / "services" / "search" / "chinese_nlp.py"
    )
    if spec is None or spec.loader is None:
        raise SystemExit("无法加载 chinese_nlp.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.get_nlp_pipeline()


def read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise SystemExit(f"缺少输入文件：{path}")
    return json.loads(path.read_text(encoding="utf-8"))


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def compose_description(item: dict[str, Any]) -> str:
    parts: list[str] = []
    overview = (item.get("overview") or "").strip()
    if overview:
        parts.append(f"产品概述：{overview}")
    attrs = [a.strip() for a in (item.get("attributes") or []) if str(a).strip()]
    if attrs:
        parts.append("产品属性：" + "；".join(attrs))
    apps = item.get("applications") or {}
    if isinstance(apps, dict) and apps:
        parts.append("产品应用：" + "；".join(f"{k}：{v}" for k, v in apps.items() if v))
    # 官网产品中心把 11 个产品分为「动物肽 / 植物肽」；该分类在 food_materials 无对应列，
    # 故以可读一行随正文落库（不新增列、不臆造），同时写入 suppliers.product_category。
    category = (item.get("category") or "").strip()
    if category:
        parts.append(f"来源分类：{category}（官网产品中心）")
    if not parts:
        return f"{item['name']}（{MANUFACTURER}官网在售食源活性多肽产品，页面未提供产品概述/属性/应用文本）。"
    return "\n".join(parts)


def build_rows(products: dict[str, Any], manifest: dict[str, Any]) -> list[dict[str, Any]]:
    manifest_by_name = {i["product_name"]: i for i in manifest.get("items", [])}
    rows: list[dict[str, Any]] = []
    errors: list[str] = []

    for item in products.get("products", []):
        name = item["name"]
        pid = item["id"]
        entry = manifest_by_name.get(name)
        if not entry:
            errors.append(f"{name}: 图片清单缺失")
            continue
        img_path = REPO_ROOT / entry["local_path"]
        if not img_path.exists():
            errors.append(f"{name}: 图片文件不存在 {img_path}")
            continue
        actual_sha = sha256_of(img_path)
        if actual_sha != entry["sha256"]:
            errors.append(f"{name}: 图片 sha256 与清单不一致")
            continue
        if entry.get("width") != entry.get("height"):
            errors.append(f"{name}: 图片非正方形（{entry.get('width')}x{entry.get('height')}）")

        image_url = f"{IMAGE_URL_PREFIX}/{name}.png"
        rows.append(
            {
                "external_id": f"{SOURCE_DB}:{pid}",
                "name_cn": name,
                "name_en": NAME_EN.get(name, ""),
                "aliases": ALIASES.get(name, []),
                "category": "普通食品",
                "sub_category": "加工成分",
                "food_homology": False,
                "description": compose_description(item),
                "image_url": image_url,
                "image_sha256": actual_sha,
                "image_path": str(img_path),
                "suppliers": {
                    "manufacturer": MANUFACTURER,
                    "website": WEBSITE,
                    "product_page": SOURCE_PAGE,
                    "product_detail_url": item.get("detail_url"),
                    "product_category": item.get("category"),
                },
                "origin_countries": ["中国"],
                "source_db": SOURCE_DB,
                "data_quality": 0.7,
                "review_status": "approved",
                "review_note": (
                    REVIEW_NOTE_BASE.format(
                        manufacturer=MANUFACTURER,
                        source_page=SOURCE_PAGE,
                        detail_url=item.get("detail_url") or "",
                        date=datetime.now().strftime("%Y-%m-%d"),
                    )
                    + EXISTING_MATERIAL_NOTES.get(name, "")
                ),
                "product_category": item.get("category"),
            }
        )

    if errors:
        raise SystemExit("数据校验失败：\n  - " + "\n  - ".join(errors))
    if len(rows) != 11:
        raise SystemExit(f"产品数量异常：期望 11，实际 {len(rows)}")
    return rows


async def upsert(rows: list[dict[str, Any]], dry_run: bool) -> None:
    import asyncpg

    nlp = load_nlp()
    now = datetime.now().replace(microsecond=0)

    for row in rows:
        tokens = nlp.build_food_search_tokens(
            name_cn=row["name_cn"],
            aliases=row["aliases"],
            effects=None,
            indications=None,
            category=row["category"],
            sub_category=row["sub_category"],
            description=row["description"],
        )
        row["tokens"] = tokens
        if not tokens.get("a"):
            raise SystemExit(f"{row['name_cn']}: 分词 token A 为空，拒绝写入")

    if dry_run:
        for row in rows:
            print(f"[dry-run] {row['external_id']:<28} {row['name_cn']:<12} {row['image_url']}")
        print(f"[dry-run] 计划写入 {len(rows)} 行，未连接数据库。")
        return

    conn = await asyncpg.connect(load_dotenv_url())
    sql = """
        INSERT INTO food_materials (
            external_id, name_cn, name_en, aliases, category, sub_category, food_homology,
            description, image_url, suppliers, origin_countries, source_db, data_quality,
            review_status, reviewed_at, review_note,
            search_tokens_a, search_tokens_b, search_tokens_c, search_tokens_d,
            created_at, updated_at
        ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10::json, $11, $12, $13,
            $14, $15, $16,
            $17, $18, $19, $20,
            $21, $22
        )
        ON CONFLICT (external_id) DO UPDATE SET
            name_cn = EXCLUDED.name_cn,
            name_en = EXCLUDED.name_en,
            aliases = EXCLUDED.aliases,
            category = EXCLUDED.category,
            sub_category = EXCLUDED.sub_category,
            description = EXCLUDED.description,
            image_url = EXCLUDED.image_url,
            suppliers = EXCLUDED.suppliers,
            origin_countries = EXCLUDED.origin_countries,
            source_db = EXCLUDED.source_db,
            data_quality = EXCLUDED.data_quality,
            review_status = EXCLUDED.review_status,
            reviewed_at = EXCLUDED.reviewed_at,
            review_note = EXCLUDED.review_note,
            search_tokens_a = EXCLUDED.search_tokens_a,
            search_tokens_b = EXCLUDED.search_tokens_b,
            search_tokens_c = EXCLUDED.search_tokens_c,
            search_tokens_d = EXCLUDED.search_tokens_d,
            updated_at = EXCLUDED.updated_at
        RETURNING id, (xmax = 0) AS inserted
    """
    try:
        async with conn.transaction():
            for row in rows:
                result = await conn.fetchrow(
                    sql,
                    row["external_id"],
                    row["name_cn"],
                    row["name_en"],
                    row["aliases"],
                    row["category"],
                    row["sub_category"],
                    row["food_homology"],
                    row["description"],
                    row["image_url"],
                    json.dumps(row["suppliers"], ensure_ascii=False),
                    row["origin_countries"],
                    row["source_db"],
                    row["data_quality"],
                    row["review_status"],
                    now,
                    row["review_note"],
                    row["tokens"]["a"],
                    row["tokens"]["b"],
                    row["tokens"]["c"],
                    row["tokens"]["d"],
                    now,
                    now,
                )
                action = "INSERT" if result["inserted"] else "UPDATE"
                print(f"{action} id={result['id']:<4} {row['name_cn']:<12} {row['image_url']}")
    finally:
        await conn.close()

    print(f"完成：{len(rows)} 行已写入 food_materials（source_db={SOURCE_DB}）。")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="只校验输入并打印计划，不写库")
    args = parser.parse_args()

    products = read_json(PRODUCTS_JSON)
    manifest = read_json(MANIFEST_JSON)
    rows = build_rows(products, manifest)
    asyncio.run(upsert(rows, args.dry_run))
    return 0


if __name__ == "__main__":
    sys.exit(main())
