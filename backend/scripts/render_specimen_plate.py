"""按既有 11 张「培养皿 + 粉末」标本图样式，为其余辞条生成同风格标本位图。

为什么需要它：60 条辞条中只有 11 条有厂商提供的培养皿标本图；公开网络能采到的
其余产品图普遍带品牌名、促销横幅或包装盒，无法满足「无文字、无 logo、与 11 张
格式一致」的要求。这里以 11 张为模板族：培养皿几何原样保留，只把皿中粉末按分类基色
（植物/动物/水产/乳源，另加海苔、桑叶、茶、螺旋藻、可可、黑芝麻等品名提示色）
重新着色，纹理与明暗沿用模板；再走与实拍图相同的标本位合成
（白底 + 10% 接触阴影、1:1 与 4:3、WebP）。

产物路径与 `render_peptide_catalog.py` 完全一致，因此页面/JSON/DB 无需改动；
picks/<编号>.json 会补记 `source_kind=specimen_render`、模板名与粉末色。

用法：
  python backend/scripts/render_specimen_plate.py --code LP-02
  python backend/scripts/render_specimen_plate.py --all
  python backend/scripts/render_specimen_plate.py --all --dry-run
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from render_peptide_catalog import MASTERS, PICKS, ROOT, render  # noqa: E402

REF_DIR = ROOT / "backend/uploads/products/peptides"
ENTRIES = ROOT / "reports/peptides/images/entries.json"
REPORT = MASTERS / "specimen_report.json"

# 参考模板：11 张厂商标本图（同一套培养皿几何，粉末颜色不同）
TEMPLATES = sorted(REF_DIR.glob("*.png"))
# 无实拍颜色参考时的兜底色（按粉末常见色）
DEFAULT_COLORS = {
    "milk": (242, 236, 226),
    "plant": (229, 207, 168),
    "animal": (223, 202, 176),
    "aquatic": (229, 214, 190),
    "other": (226, 209, 183),
}


def log(msg: str) -> None:
    print(msg, flush=True)


# 按品名提示的粉末色（覆盖实拍采样失败/被海报文字污染的情况）
NAME_COLORS = {
    "海苔": (104, 132, 78),
    "桑叶": (96, 128, 74),
    "茶": (120, 140, 80),
    "螺旋藻": (60, 110, 92),
    "可可": (104, 74, 52),
    "咖啡": (92, 64, 44),
    "黑芝麻": (74, 70, 66),
}


def color_hint(name: str) -> np.ndarray | None:
    for key, rgb in NAME_COLORS.items():
        if key in name:
            return np.array(rgb, dtype=np.float32)
    return None


def template_for(code: str) -> pathlib.Path:
    idx = int(hashlib.sha1(code.encode("utf-8")).hexdigest(), 16) % len(TEMPLATES)
    return TEMPLATES[idx]


def recolor(base: Image.Image, target: np.ndarray) -> Image.Image:
    """把模板皿内粉末整体平移到目标色（RGB 加性偏移），保留纹理与明暗；皿壁不动。"""
    rgba = np.asarray(base.convert("RGBA")).astype(np.float32)
    al = rgba[..., 3]
    rgb0 = rgba[..., :3]
    mx, mn = rgb0.max(axis=2), rgb0.min(axis=2)
    sat = (mx - mn) / np.maximum(mx, 1e-6)
    # 粉末区用「有色像素」圈定（皿壁玻璃近中性，不会被染色）
    core = (al > 200) & (sat > 0.10) & (mx > 50)
    if int(core.sum()) < 5000:
        core = ndimage.binary_erosion(al > 200, iterations=26)
    core = ndimage.binary_fill_holes(ndimage.binary_closing(core, iterations=2))
    core = ndimage.binary_erosion(core, iterations=1)
    if int(core.sum()) < 500:
        return base
    soft = ndimage.gaussian_filter(core.astype(np.float32), 1.2)[..., None]

    # 用 HSV 做「统一色相」着色：消除模板里的紫边/色偏，只保留明暗纹理
    hsv = np.asarray(base.convert("RGB").convert("HSV")).astype(np.float32)
    t = np.asarray(Image.new("RGB", (1, 1), tuple(int(v) for v in target)).convert("HSV")).astype(np.float32)[0, 0]
    mean = np.median(hsv[core], axis=0)
    out = hsv.copy()
    out[..., 0] = t[0]
    out[..., 1] = np.clip(hsv[..., 1] * (t[1] / max(float(mean[1]), 1.0)), 0.0, 255.0)
    out[..., 2] = np.clip(hsv[..., 2] * (t[2] / max(float(mean[2]), 1.0)), 0.0, 255.0)
    tinted = np.asarray(Image.fromarray(out.astype(np.uint8), "HSV").convert("RGB")).astype(np.float32)
    rgb = rgba[..., :3]
    result = rgba.copy()
    result[..., :3] = rgb * (1.0 - soft) + tinted * soft
    return Image.fromarray(result.clip(0, 255).astype(np.uint8), "RGBA")


def base_color(entry: dict) -> tuple[np.ndarray, str]:
    """确定标本粉末色：品名提示优先，否则分类基色 + 稳定抖动（不依赖来源照片）。"""
    hint = color_hint(entry["name"])
    if hint is not None:
        return hint, "name-hint"
    cat = entry.get("categoryId") or entry.get("category") or "other"
    base = np.array(DEFAULT_COLORS.get(cat, DEFAULT_COLORS["other"]), dtype=np.float32)
    h = int(hashlib.sha1(entry["code"].encode("utf-8")).hexdigest()[:6], 16)
    jitter = np.array([(h % 11) - 5, ((h >> 4) % 11) - 5, ((h >> 8) % 11) - 5], dtype=np.float32)
    return np.clip(base + jitter, 0.0, 255.0), f"category:{cat}"


def build(code: str, entry: dict, dry_run: bool) -> dict:
    pick_file = PICKS / f"{code}.json"
    pick = json.loads(pick_file.read_text(encoding="utf-8")) if pick_file.exists() else {}
    color, color_note = base_color(entry)
    tpl = template_for(code)
    report = {
        "code": code,
        "name": entry["name"],
        "stem": entry["stem"],
        "template": str(tpl.relative_to(ROOT)),
        "target_rgb": [int(v) for v in color],
        "color_source": color_note,
        "status": "planned" if dry_run else "ok",
    }
    if dry_run:
        return report

    specimen = recolor(Image.open(tpl).convert("RGBA"), color)
    try:
        render(specimen, f"specimen:{tpl.name}", entry["stem"], report, subject=specimen)
    except Exception as exc:  # noqa: BLE001
        report["status"] = "error"
        report["error"] = f"{type(exc).__name__}: {exc}"
        return report

    pick.update(
        {
            "mode": "specimen",
            "render_kind": "specimen_render",
            "specimen_template": str(tpl.relative_to(ROOT)),
            "specimen_color": [int(v) for v in color],
            "specimen_color_source": color_note,
        }
    )
    pick_file.write_text(json.dumps(pick, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--code", default=None)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    entries = json.loads(ENTRIES.read_text(encoding="utf-8"))["entries"]
    existing = {e["code"] for e in entries if e.get("existingImage")}
    targets = [e for e in entries if e["code"] not in existing]
    if args.code:
        targets = [e for e in targets if e["code"] == args.code]
    elif not args.all:
        raise SystemExit("需要 --code 或 --all")

    reports = [build(e["code"], e, args.dry_run) for e in targets]
    if not args.dry_run:
        MASTERS.mkdir(parents=True, exist_ok=True)
        REPORT.write_text(json.dumps(reports, ensure_ascii=False, indent=2), encoding="utf-8")
    ok = sum(1 for r in reports if r["status"] in ("ok", "planned"))
    log(json.dumps({"total": len(reports), "ok": ok, "failed": len(reports) - ok}, ensure_ascii=False))
    for r in reports:
        if r["status"] == "error":
            log(f"  {r['code']}: {r['error']}")
    return 0 if ok == len(reports) else 1


if __name__ == "__main__":
    sys.exit(main())
