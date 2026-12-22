"""生成 60 条辞条 hero 图的复核联系表（reports/peptides/catalog_masters/review_60.png）。

只读：按目录 JSON 的品名顺序取 `frontend/public/peptides/<品名>_4x3.webp` 拼成
8 列联系表，缺图会画红框。用于渲染后人工/agent 复核整体观感。
"""
from __future__ import annotations

import json
import pathlib

from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
ENTRIES = ROOT / "reports/peptides/images/entries.json"
WEB = ROOT / "frontend/public/peptides"
OUT = ROOT / "reports/peptides/catalog_masters/review_60.png"


def main() -> int:
    entries = json.loads(ENTRIES.read_text(encoding="utf-8"))["entries"]
    cols, tw, th = 8, 240, 180
    rows = (len(entries) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (tw + 8), rows * (th + 34)), "white")
    draw = ImageDraw.Draw(sheet)
    missing = []
    for i, entry in enumerate(entries):
        path = WEB / f"{entry['stem']}_4x3.webp"
        x = (i % cols) * (tw + 8) + 4
        y = (i // cols) * (th + 34) + 4
        if not path.exists():
            missing.append(path.name)
            draw.rectangle([x, y, x + tw, y + th], outline="red")
            draw.text((x, y + 4), f"MISSING {path.name[:14]}", fill="red")
            continue
        im = Image.open(path).convert("RGB")
        im.thumbnail((tw, th))
        sheet.paste(im, (x + (tw - im.width) // 2, y + (th - im.height) // 2))
        draw.text((x, y + th + 2), f"{entry['code']} {entry['name'][:10]}", fill="black")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    print(json.dumps({"items": len(entries), "missing": missing, "out": str(OUT.relative_to(ROOT))}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
