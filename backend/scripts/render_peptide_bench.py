"""「台面样本 / Bench Specimen」渲染：冷灰哑光台面上的完整培养皿，无任何文字。

与源图的差异：背景（冷灰实底 vs 透明）、光影（左后光 + 135° 投影 vs 无投影）、
构图（完整皿 + 顶部留白 vs 底部裁切）、画幅（1:1 / 4:5 vs 1:1 满幅）。
颜色保真：粉末像素仅做 LANCZOS 等比缩放，背景与投影均不参与粉末区域。
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
OUT_DIR = ROOT / "reports/peptides/design"

GROUND = (227, 231, 235)      # #E3E7EB
GROUND_EDGE = (217, 222, 228)  # 四角
SHADOW = (30, 36, 43)


def backdrop(w: int, h: int) -> Image.Image:
    """冷灰哑光台面：左上受光略亮，向右下收敛；四角再压暗，全程无色相偏移。"""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    # 光向渐变（左上 → 右下）
    lin = (xx / w * 0.55 + yy / h * 0.45)
    base = np.array((237, 239, 242), dtype=np.float64)   # 受光侧
    edge = np.array((225, 229, 234), dtype=np.float64)   # 背光侧
    bg = base * (1 - lin[..., None]) + edge * lin[..., None]
    # 四角再压暗（≤ 8% 明度落差，无可见边界）
    cx, cy = w / 2, h * 0.52
    d = np.hypot((xx - cx) / (w * 0.66), (yy - cy) / (h * 0.66))
    vig = np.clip(d, 0, 1)[..., None] ** 2 * 0.08
    bg = bg * (1 - vig)
    rng = np.random.default_rng(11)
    bg = np.clip(bg + rng.normal(0, 0.12, (h, w, 1)), 0, 255)
    return Image.fromarray(bg.astype(np.uint8), "RGB")


def place(
    subject: Image.Image,
    w: int,
    h: int,
    cx: float,
    cy: float,
    cast: tuple[float, float] = (96, 74),
    cast_alpha: float = 0.12,
    contact_alpha: float = 0.30,
) -> Image.Image:
    canvas = backdrop(w, h).convert("RGBA")
    px = int(cx - subject.width / 2)
    py = int(cy - subject.height / 2)
    alpha = subject.split()[3]

    # 135° 投影（右下）
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sh.paste((*SHADOW, 255), (px + int(cast[0]), py + int(cast[1])), alpha.point(lambda v: int(v * cast_alpha)))
    sh = sh.filter(ImageFilter.GaussianBlur(44))
    canvas.alpha_composite(sh)

    # 接触阴影（贴台锚点）
    ct = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ct.paste((*SHADOW, 255), (px, py + 6), alpha.point(lambda v: int(v * contact_alpha)))
    ct = ct.filter(ImageFilter.GaussianBlur(10))
    canvas.alpha_composite(ct)

    canvas.alpha_composite(subject, (px, py))
    return canvas


def render(name: str, aspect: str, out: pathlib.Path) -> dict:
    src = Image.open(SRC_DIR / f"{name}.png").convert("RGBA")
    subject = src.crop(src.getbbox())

    if aspect == "1x1":
        w = h = 1200
        target_w = 900
        cx, cy = 600, 650
    elif aspect == "4x5":
        w, h = 1200, 1500
        target_w = 940
        cx, cy = 624, 900
    else:
        raise SystemExit("aspect 仅支持 1x1 / 4x5")

    ratio = target_w / subject.width
    subject = subject.resize((target_w, int(subject.height * ratio)), Image.LANCZOS)
    canvas = place(subject, w, h, cx, cy)

    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out, "PNG", optimize=True, compress_level=9)
    return {"name": name, "aspect": aspect, "out": str(out), "bytes": out.stat().st_size}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--aspect", default="1x1", choices=["1x1", "4x5"])
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    suffix = "1x1" if args.aspect == "1x1" else "4x5"
    out = pathlib.Path(args.out) if args.out else OUT_DIR / f"{args.product}_bench_{suffix}.png"
    print(json.dumps(render(args.product, args.aspect, out), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
