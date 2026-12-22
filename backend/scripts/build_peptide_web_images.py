"""批量生成 11 个产品的「标本位」页面用图，导出到 frontend/public/peptides/。

母版（1280×960 / 1200×1200）留在 reports/peptides/design/ 供归档，
页面用 WebP：960×720（hero 320×240 的 3x）与 240×240（列表卡 72 的 3x）。
实测同图 PNG 400 KB → WebP 33 KB，与项目既有 product-*.webp 保持一致。
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
DESIGN = ROOT / "reports/peptides/design"
PUBLIC = ROOT / "frontend/public/peptides"

spec = importlib.util.spec_from_file_location("plate", ROOT / "backend/scripts/render_peptide_plate.py")
plate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plate)

GROUND = (255, 255, 255)  # 与页面卡片 --bg-secondary 同色
EXPORTS = [
    ("4x3", (960, 720)),
    ("1x1", (240, 240)),
]


def main() -> int:
    PUBLIC.mkdir(parents=True, exist_ok=True)
    names = [p.stem for p in sorted(SRC_DIR.glob("*.png"))]
    manifest = []
    for name in names:
        for aspect, size in EXPORTS:
            master = DESIGN / f"{name}_plate_{aspect}.png"
            plate.render(name, aspect, 0.82, 0.48, 0.10, master, GROUND)
            web = PUBLIC / f"{name}_{aspect}.webp"
            Image.open(master).convert("RGB").resize(size, Image.LANCZOS).save(
                web, "WEBP", quality=90, method=6
            )
            manifest.append(
                {
                    "name": name,
                    "aspect": aspect,
                    "master": str(master.relative_to(ROOT)),
                    "web": str(web.relative_to(ROOT)),
                    "web_size": list(size),
                    "web_bytes": web.stat().st_size,
                }
            )
    (DESIGN / "web_images_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    total = sum(m["web_bytes"] for m in manifest)
    print(json.dumps({"files": len(manifest), "total_kb": round(total / 1024, 1)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
