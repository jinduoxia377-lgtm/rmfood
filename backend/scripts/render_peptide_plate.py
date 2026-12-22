"""生成「标本位」版产品图：单色图底 + 接触阴影 + 不裁皿沿。

图底用 #FFFFFF，不是 #EDF1F6：11 个产品的粉末 L* 都在 72–88 之间，
浅灰底（L*≈95）与最浅的白蛋白粉只差 7.2，白粉会糊进底里；
纯白底（L* 100）把最浅的也拉开到 12.2，皿沿（L* 84–90）拉开 10–16，两头都成立。
且白底与页面卡片 --bg-secondary 同色，图位天然是「一张卡」。

与 render_peptide_flat.py 的区别：这里输出**不透明**的页面用图。
透明母版仍由 render_peptide_flat.py 负责，二者互不覆盖。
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

GROUND = (255, 255, 255)  # --bg-secondary
SHADOW = (15, 23, 42)  # slate-900
ASPECTS = {"1x1": (1200, 1200), "4x3": (1280, 960), "3x2": (1200, 800)}


def major_angle(im: Image.Image) -> float:
    a = np.array(im)
    ys, xs = np.nonzero(a[..., 3] > 200)
    xs, ys = xs - xs.mean(), ys - ys.mean()
    cxx, cyy, cxy = (xs * xs).mean(), (ys * ys).mean(), (xs * ys).mean()
    return float(0.5 * np.degrees(np.arctan2(2 * cxy, cxx - cyy)))


def straighten(im: Image.Image) -> tuple[Image.Image, float]:
    a = major_angle(im)
    best = None
    for sign in (1, -1):
        cand = im.rotate(sign * a, resample=Image.BICUBIC, expand=True)
        residual = abs(major_angle(cand))
        if best is None or residual < best[1]:
            best = (cand, residual, sign * a)
    return best[0], best[2]


def render(
    name: str,
    aspect: str,
    dish_w: float,
    cy: float,
    alpha: float,
    out: pathlib.Path,
    ground: tuple[int, int, int] = GROUND,
) -> dict:
    w, h = ASPECTS[aspect]
    src = Image.open(SRC_DIR / f"{name}.png").convert("RGBA")
    rot, used = straighten(src)
    sub = rot.crop(rot.getbbox())

    scale = (w * dish_w) / sub.width
    sub = sub.resize((round(sub.width * scale), round(sub.height * scale)), Image.LANCZOS)

    x = round(w * 0.5 - sub.width / 2)
    y = round(h * cy - sub.height / 2)

    canvas = Image.new("RGBA", (w, h), ground + (255,))

    # 接触阴影：只落在主体轮廓之外，90° 正下
    dist = w * dish_w
    off = max(1, round(dist * 0.006))
    blur = max(1, round(dist * 0.04))
    mask = sub.split()[3].point(lambda v: int(v * alpha))
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sh.paste(SHADOW + (255,), (x, y + off), mask)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    canvas.alpha_composite(sh)

    canvas.alpha_composite(sub, (x, y))
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out, "PNG", optimize=True)
    return {
        "name": name,
        "aspect": aspect,
        "canvas": [w, h],
        "dish_width_px": round(sub.width),
        "dish_ratio": round(sub.width / w, 3),
        "angle_applied": round(used, 2),
        "ground": "#%02X%02X%02X" % ground,
        "shadow_alpha": alpha,
        "out": str(out),
        "bytes": out.stat().st_size,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--aspect", default="1x1", choices=list(ASPECTS))
    ap.add_argument("--dish-width", type=float, default=0.82)
    ap.add_argument("--cy", type=float, default=0.48)
    ap.add_argument("--shadow-alpha", type=float, default=0.10)
    ap.add_argument("--ground", default="#FFFFFF")
    ap.add_argument("--suffix", default=None)
    args = ap.parse_args()

    g = args.ground.lstrip("#")
    ground = tuple(int(g[i : i + 2], 16) for i in (0, 2, 4))

    names = [p.stem for p in sorted(SRC_DIR.glob("*.png"))]
    targets = names if args.all else [args.product]
    for n in targets:
        if n not in names:
            raise SystemExit(f"未知产品：{n}")
        suffix = args.suffix or f"_plate_{args.aspect}"
        out = OUT_DIR / f"{n}{suffix}.png"
        print(
            json.dumps(
                render(n, args.aspect, args.dish_width, args.cy, args.shadow_alpha, out, ground),
                ensure_ascii=False,
            )
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
