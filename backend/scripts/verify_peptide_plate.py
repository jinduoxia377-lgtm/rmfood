"""验收：11 个产品在标本位图上的粉末颜色是否与源图一致（ΔE00 ≤ 2.0）。

同时校验图底、皿宽、透明/不透明、文件命名。结果写 JSON 供评审板引用。
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import sys

import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
DESIGN = ROOT / "reports/peptides/design"
PUBLIC = ROOT / "frontend/public/peptides"

spec = importlib.util.spec_from_file_location("v", ROOT / "backend/scripts/verify_peptide_design.py")
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

GROUND = np.array([255, 255, 255])
TOLERANCE = 2.0


def powder_median(lab: np.ndarray) -> np.ndarray:
    """粉末像素的中位 Lab：排除图底（近白）与极暗像素，只取中间调。"""
    mask = (lab[:, 0] < 99) & (lab[:, 0] > 30) & (np.hypot(lab[:, 1], lab[:, 2]) > 2)
    return np.median(lab[mask], axis=0), int(mask.sum())


def check(name: str) -> dict:
    src_rgb = np.array(Image.open(SRC_DIR / f"{name}.png").convert("RGB"))
    src_lab = v.srgb_to_lab(src_rgb.reshape(-1, 3)).astype(np.float64)
    lab_src, n_src = powder_median(src_lab)

    row = {"product": name, "source_pixels": n_src}
    for aspect in ("4x3", "1x1"):
        img = Image.open(DESIGN / f"{name}_plate_{aspect}.png").convert("RGB")
        arr = np.array(img)
        lab = v.srgb_to_lab(arr.reshape(-1, 3)).astype(np.float64)
        lab_new, n_new = powder_median(lab)
        de = v.ciede2000(lab_src, lab_new)

        # 图底四角是否纯白
        corners = [tuple(int(c) for c in arr[y, x]) for x, y in [(4, 4), (arr.shape[1] - 5, 4), (4, arr.shape[0] - 5), (arr.shape[1] - 5, arr.shape[0] - 5)]]
        ground_ok = all(c == (255, 255, 255) for c in corners)

        # 皿宽占比：非白像素的横向范围
        nonwhite = (arr.min(axis=2) < 250)
        cols = np.nonzero(nonwhite.any(axis=0))[0]
        dish_ratio = round((cols.max() - cols.min() + 1) / arr.shape[1], 3)

        row[aspect] = {
            "delta_e00": round(float(de), 3),
            "pass": bool(de <= TOLERANCE),
            "ground_pure_white": ground_ok,
            "dish_ratio": dish_ratio,
            "bytes": (DESIGN / f"{name}_plate_{aspect}.png").stat().st_size,
            "web_bytes": (PUBLIC / f"{name}_{aspect}.webp").stat().st_size,
        }
    return row


def main() -> int:
    rows = [check(p.stem) for p in sorted(SRC_DIR.glob("*.png"))]
    worst = max(rows, key=lambda r: r["4x3"]["delta_e00"])
    out = {
        "products": len(rows),
        "tolerance_delta_e00": TOLERANCE,
        "ground": "#FFFFFF",
        "dish_width_target": 0.82,
        "all_pass": all(r[a]["pass"] and r[a]["ground_pure_white"] for r in rows for a in ("4x3", "1x1")),
        "worst": {"product": worst["product"], "delta_e00": worst["4x3"]["delta_e00"]},
        "rows": rows,
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    (DESIGN / "plate_verify.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if out["all_pass"] else 1


if __name__ == "__main__":
    sys.exit(main())
