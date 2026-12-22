"""第二轮定向补采：给首轮无图/弱图的辞条换更贴近市售品名的检索词。

输出到 reports/peptides/images/candidates2/<编号>/，不覆盖首轮 candidates/，
因此不会破坏 scouts 已写好的 picks。
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("collector", ROOT / "backend/scripts/collect_peptide_images.py")
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)

QUERIES = {
    "LP-02": ["酪蛋白肽粉", "乳蛋白肽粉", "牛奶肽粉", "β-酪蛋白肽"],
    "LP-09": ["小麦低聚肽粉", "小麦肽粉 原料", "谷朊粉 肽"],
    "LP-10": ["大豆肽粉 白底", "大豆低聚肽粉", "Lunasin 大豆肽"],
    "LP-12": ["海藻肽粉", "海苔肽 原料", "紫菜肽"],
    "LP-41": ["肉蛋白肽", "鸡肉肽粉", "动物蛋白肽粉"],
    "LP-15": ["蛋清肽粉 白底", "卵清蛋白肽", "白蛋白肽粉 培养皿"],
    "LP-35": ["血红蛋白肽 白底", "血红素肽", "血红蛋白肽粉"],
    "LP-24": ["降血压肽粉", "ACE抑制肽 原料", "大豆降压肽"],
    "LP-32": ["抗氧化肽 原料", "大豆抗氧化肽", "肽粉 抗氧化"],
    "LP-33": ["DPP-IV抑制肽 原料", "降糖肽粉", "苦瓜肽粉"],
    "LP-43": ["鱼卵肽粉", "鱼籽肽", "鱼卵蛋白肽"],
}


def main() -> int:
    codes = sys.argv[1:] or list(QUERIES)
    collector.CAND = ROOT / "reports/peptides/images/candidates2"
    entries = {e["code"]: e for e in json.loads((ROOT / "reports/peptides/images/entries.json").read_text(encoding="utf-8"))["entries"]}
    summary = []
    for code in codes:
        entry = dict(entries[code])
        entry["queries"] = QUERIES[code]
        summary.append(collector.collect_entry(entry, 8))
    print(json.dumps({"done": len(summary), "candidates": sum(s["candidates"] for s in summary)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
