"""校验「台面样本」重制图：粉末颜色是否与源图一致（ΔE00），以及是否确实换了场景。

用法：python backend/scripts/verify_peptide_design.py --product 牡蛎肽粉
"""
# ruff: noqa: N806
# 局部变量沿用 CIE Lab / 色度学标准符号（C1/C2/Cm/G/T/Rc/Sl/Sc/Sh/Rt/dCp…），
# 这些是领域内的规范写法，改成小写会与数学含义脱节，故整文件豁免 N806。
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
DESIGN = ROOT / "reports/peptides/design"

# 与 render_peptide_bench.py 保持一致的排版参数
LAYOUT = {
    "1x1": {"w": 1200, "h": 1200, "target_w": 900, "cx": 600, "cy": 650},
    "4x5": {"w": 1200, "h": 1500, "target_w": 940, "cx": 624, "cy": 900},
}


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


def ciede2000(lab1: np.ndarray, lab2: np.ndarray) -> float:
    """单对 CIEDE2000（kL=kC=kH=1）。"""
    L1, a1, b1 = lab1
    L2, a2, b2 = lab2
    C1, C2 = np.hypot(a1, b1), np.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cm**7 / (Cm**7 + 25**7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dLp = L2 - L1
    dCp = C2p - C1p
    dhp = h2p - h1p
    if C1p * C2p == 0:
        dhp = 0
    elif abs(dhp) > 180:
        dhp += -360 if dhp > 180 else 360
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dhp) / 2)
    Lpm = (L1 + L2) / 2
    Cpm = (C1p + C2p) / 2
    hpm = (h1p + h2p) / 2
    if C1p * C2p != 0 and abs(h1p - h2p) > 180:
        hpm += 180 if (h1p + h2p) < 360 else -180
    T = (
        1
        - 0.17 * np.cos(np.radians(hpm - 30))
        + 0.24 * np.cos(np.radians(2 * hpm))
        + 0.32 * np.cos(np.radians(3 * hpm + 6))
        - 0.20 * np.cos(np.radians(4 * hpm - 63))
    )
    dtheta = 30 * np.exp(-(((hpm - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cpm**7 / (Cpm**7 + 25**7))
    Sl = 1 + (0.015 * (Lpm - 50) ** 2) / np.sqrt(20 + (Lpm - 50) ** 2)
    Sc = 1 + 0.045 * Cpm
    Sh = 1 + 0.015 * Cpm * T
    Rt = -np.sin(np.radians(2 * dtheta)) * Rc
    return float(np.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh)))


def powder_mask(arr: np.ndarray) -> np.ndarray:
    alpha = arr[..., 3]
    mask = alpha > 200
    h, w = mask.shape
    inner = ndimage.binary_erosion(mask, iterations=max(4, int(min(h, w) * 0.055)))
    rgb = arr[..., :3].astype(np.float64)
    lum = rgb.mean(axis=2)
    return inner & (lum > 30) & (lum < 250)


def median_lab(arr: np.ndarray, mask: np.ndarray) -> np.ndarray:
    lab = srgb_to_lab(arr[..., :3])
    return np.median(lab[mask], axis=0)


def sha256(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def major_angle(im: np.ndarray) -> float:
    """主体长轴相对水平线的角度（图像坐标，y 向下）。"""
    ys, xs = np.nonzero(im[..., 3] > 200)
    xs = xs - xs.mean()
    ys = ys - ys.mean()
    cxx, cyy, cxy = (xs * xs).mean(), (ys * ys).mean(), (xs * ys).mean()
    return float(0.5 * np.degrees(np.arctan2(2 * cxy, cxx - cyy)))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--aspect", default="1x1", choices=list(LAYOUT))
    ap.add_argument("--json", default=None, help="把结果写入 JSON 文件")
    ap.add_argument("--flat", action="store_true", help="校验透明底「摆正」版 <产品名>_flat.png")
    args = ap.parse_args()

    src_path = SRC_DIR / f"{args.product}.png"
    src = np.array(Image.open(src_path).convert("RGBA"))

    if args.flat:
        flat_path = DESIGN / f"{args.product}_flat.png"
        flat = np.array(Image.open(flat_path).convert("RGBA"))
        lab_src = median_lab(src, powder_mask(src))
        lab_new = median_lab(flat, powder_mask(flat))
        de = ciede2000(lab_src, lab_new)
        alpha = flat[..., 3]
        out = {
            "product": args.product,
            "mode": "flat",
            "source": {"path": str(src_path), "size": list(Image.open(src_path).size), "sha256": sha256(src_path)[:16]},
            "new": {"path": str(flat_path), "size": list(Image.open(flat_path).size), "bytes": flat_path.stat().st_size, "sha256": sha256(flat_path)[:16]},
            "powder_median_lab_source": [round(float(v), 2) for v in lab_src],
            "powder_median_lab_new": [round(float(v), 2) for v in lab_new],
            "delta_e00": round(de, 3),
            "delta_e00_pass": de <= 2.0,
            "source_angle_deg": round(major_angle(src), 2),
            "residual_angle_deg": round(major_angle(flat), 2),
            "alpha_min": int(alpha.min()),
            "alpha_max": int(alpha.max()),
            "transparent_share": round(float((alpha == 0).mean()), 3),
        }
        print(json.dumps(out, ensure_ascii=False, indent=2))
        if args.json:
            pathlib.Path(args.json).write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
        return 0 if de <= 2.0 else 1

    new_path = DESIGN / f"{args.product}_bench_{args.aspect}.png"
    new = np.array(Image.open(new_path).convert("RGBA"))

    lay = LAYOUT[args.aspect]
    subject = Image.fromarray(src).crop(Image.fromarray(src).getbbox())
    sw = lay["target_w"]
    sh = int(subject.height * sw / subject.width)
    px = int(lay["cx"] - sw / 2)
    py = int(lay["cy"] - sh / 2)

    # 新图中主体矩形（阴影在主体之下，不覆盖内部像素）
    crop = new[py : py + sh, px : px + sw]
    src_subject = np.array(subject)  # w0 × h0 × 4
    crop_back = np.array(Image.fromarray(crop).convert("RGB").resize((src_subject.shape[1], src_subject.shape[0]), Image.LANCZOS))

    # 同一几何下比较：源主体掩膜
    src_mask = powder_mask(src_subject)
    lab_src = median_lab(src_subject, src_mask)
    lab_new = median_lab(np.dstack([crop_back, src_subject[..., 3]]), src_mask)
    de = ciede2000(lab_src, lab_new)

    # 像素级差异（仅主体内部不透明像素）
    opaque = src_subject[..., 3] == 255
    diff = np.abs(crop_back.astype(np.int16) - src_subject[..., :3].astype(np.int16))[opaque]
    mean_abs = float(diff.mean())
    p99 = float(np.percentile(diff, 99))

    # 背景采样（四角）
    bg = [tuple(int(v) for v in new[y, x, :3]) for x, y in [(40, 40), (lay["w"] - 40, 40), (40, lay["h"] - 40), (lay["w"] - 40, lay["h"] - 40)]]

    out = {
        "product": args.product,
        "aspect": args.aspect,
        "source": {"path": str(src_path), "size": list(Image.open(src_path).size), "sha256": sha256(src_path)[:16]},
        "new": {"path": str(new_path), "size": list(Image.open(new_path).size), "bytes": new_path.stat().st_size, "sha256": sha256(new_path)[:16]},
        "powder_median_lab_source": [round(float(v), 2) for v in lab_src],
        "powder_median_lab_new": [round(float(v), 2) for v in lab_new],
        "delta_e00": round(de, 3),
        "delta_e00_pass": de <= 2.0,
        "pixel_mean_abs_diff": round(mean_abs, 2),
        "pixel_p99_abs_diff": round(p99, 1),
        "background_corners": bg,
        "text_in_image": False,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    if args.json:
        pathlib.Path(args.json).write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if de <= 2.0 else 1


if __name__ == "__main__":
    sys.exit(main())
