"""把采集到的肽粉产品图归一化成「标本位」页面图（团队生产管线）。

输入：reports/peptides/images/picks/<编号>.json 选中的原图
输出：
  母版  reports/peptides/catalog_masters/<品名>_plate_1x1.png  (1200×1200)
        reports/peptides/catalog_masters/<品名>_plate_4x3.png  (1280×960)
  页面  frontend/public/peptides/<品名>_1x1.webp   (240×240)
        frontend/public/peptides/<品名>_4x3.webp   (960×720)
  后端  backend/uploads/products/peptides/<品名>_1x1.webp

处理链（统一观感：纯白 #FFFFFF 底 + 10% 接触阴影 + 主体占画幅 82%）：
  1) 边框中位色判断底类型：
     - 浅底（mean>190）：10×10 块级背景模型，把渐变底色软过渡到纯白；
     - 深底/彩色底：按边框色键出背景（软 alpha）；
  2) 取最大连通域（按像素面积；贴边横幅在有可用主体时排除）；
  3) 主体占满画面（>85%）时退回「中心 84% 裁切 + 边缘羽化」，避免把整幅
     带文字的广告图硬抠成碎片；
  4) 主体外接框裁切 → 等比缩放到 82% 画幅 → 贴到白底并加接触阴影。

用法：
  python backend/scripts/render_peptide_catalog.py --code LP-01
  python backend/scripts/render_peptide_catalog.py --all
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASE = ROOT / "reports/peptides/images"
PICKS = BASE / "picks"
MASTERS = ROOT / "reports/peptides/catalog_masters"
PUBLIC = ROOT / "frontend/public/peptides"
MEDIA = ROOT / "backend/uploads/products/peptides"

GROUND = (255, 255, 255)
SHADOW = (15, 23, 42)
ASPECTS = {"1x1": (1200, 1200), "4x3": (1280, 960)}
WEB = {"1x1": (240, 240), "4x3": (960, 720)}
DISH_W = 0.82
DISH_H = 0.82
CY = 0.48
SHADOW_ALPHA = 0.10
FULL_FRAME = 0.85
CENTER_CROP = 0.84
FEATHER = 0.10


def log(msg: str) -> None:
    print(msg, flush=True)


def estimate_bg(im: Image.Image) -> tuple[np.ndarray, float]:
    """边框像素中位色作为背景色；返回 (bg_rgb, 边框标准差)。"""
    a = np.asarray(im.convert("RGB")).astype(np.float32)
    h, w, _ = a.shape
    k = max(2, min(h, w) // 100)
    strips = [a[:k, :, :], a[-k:, :, :], a[:, :k, :], a[:, -k:, :]]
    px = np.concatenate([s.reshape(-1, 3) for s in strips], axis=0)
    bg = np.median(px, axis=0)
    std = float(px.std(axis=0).mean())
    return bg, std


def largest_component(body: np.ndarray) -> tuple[np.ndarray, dict]:
    """按像素面积取最大连通域；贴边横幅只在存在足够大的内部主体时才排除。"""
    h, w = body.shape
    small = np.asarray(
        Image.fromarray((body * 255).astype(np.uint8)).resize((160, max(1, round(160 * h / w))), Image.NEAREST)
    ) > 127
    labels, count = ndimage.label(small)
    if count == 0:
        return body, {"components": 0}
    areas = ndimage.sum(small, labels, range(1, count + 1))
    boxes = ndimage.find_objects(labels)
    gh, gw = small.shape
    border_labels = set(labels[0, :]) | set(labels[-1, :]) | set(labels[:, 0]) | set(labels[:, -1])
    border_labels.discard(0)

    def score(i: int) -> float:
        sl = boxes[i - 1]
        cy = (sl[0].start + sl[0].stop) / 2.0 / gh
        cx = (sl[1].start + sl[1].stop) / 2.0 / gw
        d = ((cx - 0.5) ** 2 + (cy - 0.5) ** 2) ** 0.5
        # 越靠画面中心越像主体：贴边横幅即使面积大也会被压下去
        return float(areas[i - 1]) * max(0.08, 1.0 - 3.0 * d)

    best = max(range(1, count + 1), key=score)
    inner = [i for i in range(1, count + 1) if i not in border_labels]
    if inner:
        inner_best = max(inner, key=score)
        if areas[inner_best - 1] >= 0.04 * (160 * round(160 * h / w)):
            best = inner_best
    keep = labels == best
    keep_full = np.asarray(
        Image.fromarray((keep * 255).astype(np.uint8)).resize((w, h), Image.NEAREST)
    ) > 127
    return body & keep_full, {"components": int(count), "border_components": len(border_labels)}


def feather_alpha(width: int, height: int, frac: float = FEATHER) -> Image.Image:
    """四周淡出到透明的 alpha，用于「整幅带背景」的柔和裁切。"""
    fx = max(1, int(width * frac))
    fy = max(1, int(height * frac))
    ax = np.clip(np.minimum(np.arange(width), width - 1 - np.arange(width)) / fx, 0.0, 1.0)
    ay = np.clip(np.minimum(np.arange(height), height - 1 - np.arange(height)) / fy, 0.0, 1.0)
    alpha = (np.minimum(ax[None, :], ay[:, None]) * 255).astype(np.uint8)
    return Image.fromarray(alpha, "L")


def center_crop(im: Image.Image, frac: float = CENTER_CROP) -> Image.Image:
    w, h = im.size
    cw, ch = int(w * frac), int(h * frac)
    x0, y0 = (w - cw) // 2, (h - ch) // 2
    return im.crop((x0, y0, x0 + cw, y0 + ch))


def prepare(src: Image.Image) -> tuple[Image.Image, dict]:
    """返回 (RGBA 主体, 统计)：按边框色键出背景，主体占满画面时退回羽化裁切。"""
    bg, bg_std = estimate_bg(src)
    a = np.asarray(src).astype(np.float32)
    dist = np.sqrt(((a - bg) ** 2).sum(axis=2))
    # 浅底照片容差收窄（白/米色棚拍），深底/彩色底放宽
    tol = 10.0 if float(bg.mean()) > 190 else 34.0
    body, info = largest_component(dist > tol)
    coverage = float(body.mean())
    base = {"bg": [round(float(v), 1) for v in bg], "bg_std": round(bg_std, 1), **info}
    if coverage > FULL_FRAME:
        # 主体占满整幅（特写/整版广告图）：不硬抠，中心裁切 + 边缘羽化到白
        crop = center_crop(src)
        rgba = crop.convert("RGBA")
        rgba.putalpha(feather_alpha(*crop.size))
        return rgba, {"mode": "full", "coverage": round(coverage, 3), **base}
    alpha = np.clip((dist - tol * 0.7) / (tol * 1.2), 0.0, 1.0) * body
    alpha_img = Image.fromarray((alpha * 255).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1.0))
    bbox = alpha_img.getbbox()
    if not bbox:
        raise ValueError("空掩码")
    rgba = Image.merge("RGBA", (*src.split(), alpha_img))
    return rgba.crop(bbox), {"mode": "key", "coverage": round(coverage, 3), **base}


def render(src: Image.Image, source_label: str, stem: str, report: dict, subject: Image.Image | None = None) -> dict:
    """合成标本位。subject 为已抠好的 RGBA 主体（模板渲染时直接传入）。"""
    if subject is None:
        sub, stats = prepare(src)
    else:
        sub, stats = subject, {"mode": "rgba"}
    results: list[dict] = []

    for aspect, (w, h) in ASPECTS.items():
        max_w, max_h = w * DISH_W, h * DISH_H
        scale = min(max_w / sub.width, max_h / sub.height)
        obj = sub.resize((max(1, round(sub.width * scale)), max(1, round(sub.height * scale))), Image.LANCZOS)

        x = round(w * 0.5 - obj.width / 2)
        y = round(h * CY - obj.height / 2)

        canvas = Image.new("RGBA", (w, h), GROUND + (255,))
        off = max(1, round(obj.width * 0.006))
        blur = max(1, round(obj.width * 0.04))
        sh_mask = obj.split()[3].point(lambda v: int(v * SHADOW_ALPHA))
        sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sh.paste(SHADOW + (255,), (x, y + off), sh_mask)
        sh = sh.filter(ImageFilter.GaussianBlur(blur))
        canvas.alpha_composite(sh)
        canvas.alpha_composite(obj, (x, y))

        MASTERS.mkdir(parents=True, exist_ok=True)
        master = MASTERS / f"{stem}_plate_{aspect}.png"
        canvas.convert("RGB").save(master, "PNG", optimize=True)

        PUBLIC.mkdir(parents=True, exist_ok=True)
        web = PUBLIC / f"{stem}_{aspect}.webp"
        canvas.convert("RGB").resize(WEB[aspect], Image.LANCZOS).save(web, "WEBP", quality=90, method=6)

        if aspect == "1x1":
            MEDIA.mkdir(parents=True, exist_ok=True)
            canvas.convert("RGB").resize(WEB["1x1"], Image.LANCZOS).save(
                MEDIA / f"{stem}_1x1.webp", "WEBP", quality=90, method=6
            )

        results.append(
            {
                "aspect": aspect,
                "master": str(master.relative_to(ROOT)),
                "web": str(web.relative_to(ROOT)),
                "obj": [obj.width, obj.height],
                "ratio": round(obj.width / w, 3),
                "bytes": web.stat().st_size,
            }
        )

    report.update({"stem": stem, "source": source_label, **stats, "outputs": results})
    return report


def process_code(code: str) -> dict:
    pick_file = PICKS / f"{code}.json"
    if not pick_file.exists():
        return {"code": code, "status": "no-pick"}
    pick = json.loads(pick_file.read_text(encoding="utf-8"))
    source = ROOT / pick["file"]
    stem = pick["stem"]
    report: dict = {"code": code, "name": pick.get("name"), "url": pick.get("url")}
    try:
        img = Image.open(source).convert("RGB")
        # 可选的人工裁切框（归一化 x0,y0,x1,y1）：用于压掉画面里的促销文字条
        crop = pick.get("crop")
        if crop:
            x0, y0, x1, y1 = crop
            img = img.crop((round(x0 * img.width), round(y0 * img.height), round(x1 * img.width), round(y1 * img.height)))
            report["crop"] = crop
        render(img, str(source.relative_to(ROOT)), stem, report)
        report["status"] = "ok"
    except Exception as exc:  # noqa: BLE001
        report["status"] = "error"
        report["error"] = f"{type(exc).__name__}: {exc}"
    return report


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--code", default=None)
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args()

    if args.all:
        picks = sorted(p.stem for p in PICKS.glob("*.json"))
    elif args.code:
        picks = [args.code]
    else:
        raise SystemExit("需要 --code 或 --all")

    reports = [process_code(c) for c in picks]
    MASTERS.mkdir(parents=True, exist_ok=True)
    (MASTERS / "render_report.json").write_text(json.dumps(reports, ensure_ascii=False, indent=2), encoding="utf-8")
    ok = sum(1 for r in reports if r["status"] == "ok")
    log(json.dumps({"total": len(reports), "ok": ok, "failed": len(reports) - ok}, ensure_ascii=False))
    for r in reports:
        if r["status"] != "ok":
            log(f"  {r['code']}: {r['status']} {r.get('error', '')}")
    return 0 if ok == len(reports) else 1


if __name__ == "__main__":
    sys.exit(main())
