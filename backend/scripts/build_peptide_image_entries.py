"""生成 60 条食源活性多肽的图片采集清单（reports/peptides/images/entries.json）。

只读 frontend/src/knowledge/peptide-catalog.json，不改动目录数据。
每条给出：编号、辞条名、英文名、来源分类、现有图（如有）、建议检索词、文件名基名。
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
CATALOG = ROOT / "frontend/src/knowledge/peptide-catalog.json"
OUT = ROOT / "reports/peptides/images/entries.json"

# 与 add_catalog_images.py 保持一致的既有产品图映射（这些条目已有真实厂商产品图）
EXISTING = {
    "LP-22": "牡蛎肽粉",
    "LP-37": "海参肽粉",
    "LP-30": "牦牛骨胶原蛋白肽粉",
    "LP-45": "白蛋白肽粉",
    "LP-28": "燕麦肽粉",
    "LP-51": "人参低聚肽粉",
    "LP-49": "核桃低聚肽粉",
}

# 检索词特例：辞条名不适合直接拼「粉」时给更贴近市售品名的词
QUERY_OVERRIDES = {
    "LP-01": ["乳三肽粉", "乳三肽", "乳源三肽"],
    "LP-02": ["β-酪啡肽", "酪啡肽", "BCM-7"],
    "LP-04": ["酪蛋白磷酸肽", "CPP 酪蛋白磷酸肽", "酪蛋白磷酸肽粉"],
    "LP-05": ["乳铁蛋白粉", "乳铁蛋白"],
    "LP-10": ["Lunasin 大豆", "lunasin peptide", "露那辛"],
    "LP-14": ["肌肽 鹅肌肽", "咪唑二肽", "肌肽粉"],
    "LP-16": ["丝肽粉", "丝素肽", "蚕丝肽"],
    "LP-23": ["谷氨酰胺肽", "谷氨酰胺肽粉", "谷氨酰胺"],
    "LP-24": ["ACE抑制肽", "降血压肽", "ACE inhibitory peptide"],
    "LP-32": ["抗氧化肽", "抗氧化肽粉", "antioxidant peptide"],
    "LP-33": ["DPP-IV抑制肽", "DPP4抑制肽", "DPP-IV inhibitory peptide"],
    "LP-34": ["抗菌肽", "抗微生物肽", "antimicrobial peptide"],
    "LP-50": ["菠萝蜜肽", "菠萝蜜蛋白肽"],
    "LP-55": ["阿胶肽", "阿胶低聚肽", "阿胶肽粉"],
    "LP-57": ["蛋壳膜肽", "蛋壳膜胶原肽"],
}

BAD_CHARS = re.compile(r'[\\/:*?"<>|\r\n\t]')


def stem_for(name: str) -> str:
    """文件名基名：保留中文/希腊字母/括号，去掉 Windows 非法字符。"""
    return BAD_CHARS.sub("", name).strip().strip(".")


def main() -> int:
    data = json.loads(CATALOG.read_text(encoding="utf-8"))
    entries = []
    for cat in data["catalogCategories"]:
        for item in cat["catalogCategoryItems"]:
            code = item["catalogItemId"]
            name = item["catalogItemName"]
            existing = EXISTING.get(code)
            queries = QUERY_OVERRIDES.get(code) or [
                f"{name}粉",
                f"{name}肽粉",
                name,
            ]
            entries.append(
                {
                    "code": code,
                    "name": name,
                    "nameEn": item.get("catalogItemNameEn", ""),
                    "categoryId": cat["catalogCategoryId"],
                    "categoryName": cat["catalogCategoryName"],
                    "existingImage": bool(item.get("catalogItemImageUrl")),
                    "existingProduct": existing,
                    "stem": stem_for(existing or name),
                    "queries": queries,
                }
            )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"count": len(entries), "entries": entries}, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"count": len(entries), "withExisting": sum(1 for e in entries if e["existingImage"]), "out": str(OUT)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
