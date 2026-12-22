"""生成 11 个产品的粉末色基线（color_spec.json），用于设计验收。"""
# ruff: noqa: N806
# L / C 是 CIE Lab 亮度与彩度的标准符号，小写化会与领域含义脱节。
from __future__ import annotations

import glob
import json
import pathlib

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / "backend/uploads/products/peptides"
OUT = ROOT / "reports/peptides/design/color_spec.json"


def srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    c = rgb.astype(np.float64) / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array(
        [
            [0.4124564, 0.3575761, 0.1804375],
            [0.2126729, 0.7151522, 0.0721750],
            [0.0193339, 0.1191920, 0.9503041],
        ]
    )
    xyz = c @ m.T
    white = np.array([0.95047, 1.0, 1.08883])
    t = xyz / white
    f = np.where(t > 0.008856, np.cbrt(t), (7.787 * t) + 16.0 / 116.0)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def main() -> None:
    products = []
    for path in sorted(glob.glob(str(SRC / "*.png"))):
        name = pathlib.Path(path).stem
        arr = np.array(Image.open(path).convert("RGBA"))
        alpha = arr[..., 3]
        mask = alpha > 200
        inner = ndimage_erode(mask)
        rgb = arr[..., :3]
        sel = rgb[inner].astype(np.float64)
        lum = sel.mean(axis=1)
        keep = (lum > 30) & (lum < 250)
        sel = sel[keep]
        med = np.median(sel, axis=0)
        lab = srgb_to_lab(sel.reshape(1, -1, 3))[0]
        L = lab[:, 0]
        C = np.hypot(lab[:, 1], lab[:, 2])
        products.append(
            {
                "name": name,
                "median_srgb": "#%02x%02x%02x" % tuple(int(round(v)) for v in med),
                "median_lab": [round(float(v), 2) for v in srgb_to_lab(med.reshape(1, 1, 3))[0, 0]],
                "p10_l": round(float(np.percentile(L, 10)), 1),
                "p90_l": round(float(np.percentile(L, 90)), 1),
                "median_chroma": round(float(np.median(C)), 1),
            }
        )

    spec = {
        "reference_white": "D65",
        "illuminant": "D65, 2° observer",
        "method": "alpha>200 → 向内腐蚀 5.5% → 排除 L<30/L>250 → 取通道中位色 → sRGB→CIELAB",
        "tolerance": {
            "dE00_max": 2.0,
            "hue_deg_max": 2.0,
            "chroma_gain_max": 1.05,
            "L_median_delta_max": 3.0,
        },
        "products": products,
    }
    OUT.write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(products)} products -> {OUT}")


def ndimage_erode(mask: np.ndarray) -> np.ndarray:

    h, w = mask.shape
    return ndimage.binary_erosion(mask, iterations=max(4, int(min(h, w) * 0.055)))


if __name__ == "__main__":
    main()
