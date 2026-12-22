"""把产品图「摆正」并输出透明底：旋转使培养皿长轴水平，裁切、等比缩放、居中。

- 背景：完全透明（RGBA），不生成任何底色/投影；
- 颜色：仅旋转 + LANCZOS 缩放，不做调色、锐化、滤镜；
- 命名：<产品名>_flat.png，与源文件 <产品名>.png 不冲突。
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
OUT_DIR = ROOT / "reports/peptides/design"


def major_angle(im: Image.Image) -> float:
    """返回主体长轴相对水平线的角度（图像坐标，y 向下；-21.4° ≈ 向右上倾斜）。"""
    a = np.array(im)
    ys, xs = np.nonzero(a[..., 3] > 200)
    xs = xs - xs.mean()
    ys = ys - ys.mean()
    cxx, cyy, cxy = (xs * xs).mean(), (ys * ys).mean(), (xs * ys).mean()
    return float(0.5 * np.degrees(np.arctan2(2 * cxy, cxx - cyy)))


def straighten(im: Image.Image) -> tuple[Image.Image, float]:
    """旋转到长轴水平；同时返回实际施加的旋转角（PIL 正角为逆时针）。"""
    a = major_angle(im)
    best = None
    for sign in (1, -1):
        cand = im.rotate(sign * a, resample=Image.BICUBIC, expand=True)
        residual = abs(major_angle(cand))
        if best is None or residual < best[1]:
            best = (cand, residual, sign * a)
    return best[0], best[2]


def flatten(
    name: str,
    size: int,
    margin: float,
    angle: float | None,
    out: pathlib.Path,
    shadow: bool = False,
    shadow_alpha: float = 0.20,
) -> dict:
    src = Image.open(SRC_DIR / f"{name}.png").convert("RGBA")
    if angle is None:
        rot, used = straighten(src)
    else:
        rot, used = src.rotate(angle, resample=Image.BICUBIC, expand=True), angle

    sub = rot.crop(rot.getbbox())
    box = size * (1 - 2 * margin)
    scale = min(box / sub.width, box / sub.height)
    sub = sub.resize((round(sub.width * scale), round(sub.height * scale)), Image.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pos = ((size - sub.width) // 2, (size - sub.height) // 2)
    if shadow:
        from PIL import ImageFilter

        a = sub.split()[3].point(lambda v: int(v * shadow_alpha))
        sh = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        sh.paste((31, 41, 55, 255), (pos[0], pos[1] + 14), a)
        sh = sh.filter(ImageFilter.GaussianBlur(28))
        canvas.alpha_composite(sh)
    canvas.alpha_composite(sub, pos)
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out, "PNG", optimize=True)
    return {
        "name": name,
        "angle_applied": round(used, 2),
        "residual_angle": round(abs(major_angle(canvas)), 2),
        "subject_px": [sub.width, sub.height],
        "canvas": [size, size],
        "shadow": shadow,
        "out": str(out),
        "bytes": out.stat().st_size,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--size", type=int, default=1200)
    ap.add_argument("--margin", type=float, default=0.08)
    ap.add_argument("--angle", type=float, default=None, help="手动指定旋转角（PIL 正角为逆时针）")
    ap.add_argument("--shadow", action="store_true", help="在透明底上烘焙一层柔和接触阴影")
    ap.add_argument("--shadow-alpha", type=float, default=0.20)
    ap.add_argument("--suffix", default=None, help="输出文件名后缀，默认按是否带阴影取 _flat / _flat_shadow")
    args = ap.parse_args()

    names = [p.stem for p in sorted(SRC_DIR.glob("*.png"))]
    targets = names if args.all else [args.product]
    for n in targets:
        if n not in names:
            raise SystemExit(f"未知产品：{n}")
        suffix = args.suffix or ("_flat_shadow" if args.shadow else "_flat")
        out = OUT_DIR / f"{n}{suffix}.png"
        print(
            json.dumps(
                flatten(
                    n,
                    args.size,
                    args.margin,
                    args.angle,
                    out,
                    shadow=args.shadow,
                    shadow_alpha=args.shadow_alpha,
                ),
                ensure_ascii=False,
            )
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
