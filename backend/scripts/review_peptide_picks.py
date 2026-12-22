"""汇总 scouts 的选图结果，出一张复核联系表（picks_review.png）。

读取 reports/peptides/images/picks/*.json：
  - 有 file 的条目：贴缩略图 + 编号/品名/quality/source_kind；
  - status=none 的条目：单独列出，方便补采。
只读，不改任何文件。
"""
from __future__ import annotations

import json
import pathlib

from PIL import Image, ImageDraw

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = ROOT / "reports/peptides/images"
PICKS = BASE / "picks"
ENTRIES = BASE / "entries.json"


def main() -> int:
    spec = {e["code"]: e for e in json.loads(ENTRIES.read_text(encoding="utf-8"))["entries"]}
    picks = []
    missing = []
    for path in sorted(PICKS.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("status") == "none" or not data.get("file"):
            missing.append(data)
            continue
        picks.append(data)

    picks.sort(key=lambda p: p["code"])
    cols, thumb = 8, 220
    rows = (len(picks) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (thumb + 10), rows * (thumb + 40) + 10), "white")
    draw = ImageDraw.Draw(sheet)
    for idx, pick in enumerate(picks):
        x = (idx % cols) * (thumb + 10) + 5
        y = (idx // cols) * (thumb + 40) + 5
        try:
            im = Image.open(ROOT / pick["file"]).convert("RGB")
            im.thumbnail((thumb, thumb))
            sheet.paste(im, (x + (thumb - im.width) // 2, y + (thumb - im.height) // 2))
        except Exception:
            draw.rectangle([x, y, x + thumb, y + thumb], outline="red")
        draw.text((x, y + thumb + 4), f"{pick['code']} {spec.get(pick['code'], {}).get('name', '')[:12]}", fill="black")
        draw.text((x, y + thumb + 18), f"{pick.get('quality', '?')} / {pick.get('source_kind', '?')[:12]}", fill="gray")

    out = BASE / "picks_review.png"
    sheet.save(out)
    print(json.dumps({"picked": len(picks), "none": [m.get("code") for m in missing], "out": str(out.relative_to(ROOT))}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
