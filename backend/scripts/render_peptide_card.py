"""食源活性多肽「标本卡」渲染：把源产品照重构为全新的 1200×1200 图鉴卡。

设计约束（与设计团队规范一致）
- 新构图：暖白纸感地色 + 细圆环 + 左侧色卡书脊 + 底部信息区；与源图（纯白透明底、正面居中皿）在
  构图 / 背景 / 光影 / 版式四个维度均不同；
- 颜色保真：粉末像素直接取自源图 alpha 主体，仅做 LANCZOS 等比缩放，不做任何调色、滤镜、白平衡；
- 文字白名单：产品名、英文名、分类、厂商、来源站、序号、系统标签；不写任何未经证实的参数与功效。

用法：
  python backend/scripts/render_peptide_card.py --product 牡蛎肽粉
  python backend/scripts/render_peptide_card.py --all
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC_DIR = ROOT / "backend/uploads/products/peptides"
OUT_DIR = ROOT / "reports/peptides/design"
PRODUCTS_JSON = ROOT / "reports/peptides/products.json"

W = H = 1200
MARGIN = 88
PAPER_TOP = (246, 242, 234)
PAPER_BOTTOM = (237, 230, 218)
INK = (30, 27, 22)
INK2 = (74, 67, 53)
INK3 = (110, 101, 87)
RULE = (207, 197, 180)
SPINE = (198, 165, 107)

FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
FONT_REG = r"C:\Windows\Fonts\msyh.ttc"
FONT_LIGHT = r"C:\Windows\Fonts\msyhl.ttc"


def _load_name_en() -> dict[str, str]:
    spec = importlib.util.spec_from_file_location(
        "_imp", ROOT / "backend/scripts/import_chinayuanshengtai_peptides.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.NAME_EN


NAME_EN = _load_name_en()


def load_products() -> list[dict]:
    return json.loads(PRODUCTS_JSON.read_text(encoding="utf-8"))["products"]


def powder_median(im: Image.Image) -> tuple[int, int, int]:
    """粉末主体中位色：alpha 取主体 → 向内腐蚀剔除器皿玻璃边缘 → 取中位色。"""
    arr = np.array(im)
    alpha = arr[..., 3]
    rgb = arr[..., :3]
    mask = alpha > 200
    h, w = mask.shape
    inner = ndimage.binary_erosion(mask, iterations=max(4, int(min(h, w) * 0.055)))
    sel = rgb[inner].astype(np.float64)
    lum = sel.mean(axis=1)
    sel = sel[(lum > 30) & (lum < 250)]
    med = np.median(sel, axis=0)
    return tuple(int(round(v)) for v in med)


def paper_background() -> Image.Image:
    top = np.array(PAPER_TOP, dtype=np.float64)
    bottom = np.array(PAPER_BOTTOM, dtype=np.float64)
    ramp = np.linspace(0, 1, H)[:, None, None]
    bg = top[None, None, :] * (1 - ramp) + bottom[None, None, :] * ramp
    bg = np.repeat(bg, W, axis=1)
    rng = np.random.default_rng(7)
    grain = rng.normal(0, 0.2, (H, W, 1))
    bg = np.clip(bg + grain, 0, 255)
    return Image.fromarray(bg.astype(np.uint8), "RGB")


def baseline_top(font: ImageFont.FreeTypeFont, baseline: float) -> float:
    ascent, _ = font.getmetrics()
    return baseline - ascent


def draw_baseline(d, x, baseline, text, font, fill, spacing=0.0):
    y = baseline_top(font, baseline)
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill)
        x += d.textlength(ch, font=font) + spacing


def spaced_width(d, text, font, spacing):
    if not text:
        return 0.0
    return sum(d.textlength(c, font=font) + spacing for c in text) - spacing


def render(name: str, index: int, total: int, out: pathlib.Path) -> dict:
    meta = next(p for p in load_products() if p["name"] == name)
    src = Image.open(SRC_DIR / f"{name}.png").convert("RGBA")
    powder = powder_median(src)

    canvas = paper_background().convert("RGBA")

    # 细圆环（框景，替代源图纯白底）
    ring = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.ellipse([W / 2 - 404, 86, W / 2 + 404, 894], outline=(198, 186, 166, 40), width=1)
    rd.ellipse([W / 2 - 428, 62, W / 2 + 428, 918], outline=(198, 186, 166, 22), width=1)
    canvas.alpha_composite(ring)

    # 左侧色卡书脊：粉末本体色（不改色，仅取色）
    spine = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(spine)
    sd.rounded_rectangle([48, 48, 54, H - 48], radius=3, fill=(*SPINE, 255))
    canvas.alpha_composite(spine)

    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    f_h = ImageFont.truetype(FONT_REG, 20)
    f_name = ImageFont.truetype(FONT_BOLD, 84)
    f_en = ImageFont.truetype(FONT_REG, 30)
    f_chip = ImageFont.truetype(FONT_REG, 22)
    f_meta = ImageFont.truetype(FONT_REG, 22)
    f_foot = ImageFont.truetype(FONT_LIGHT, 20)

    # 页眉
    draw_baseline(d, MARGIN, 96, f"{index:02d} / {total:02d}", f_h, INK3, 3)
    head = "RMFOOD · PEPTIDE SPECIMEN"
    hw = spaced_width(d, head, f_h, 2.4)
    draw_baseline(d, W - MARGIN - hw, 96, head, f_h, INK3, 2.4)
    d.line([MARGIN, 112, W - MARGIN, 112], fill=(*RULE, 255), width=1)

    # 主体：源图粉末像素，仅等比缩放
    subject = src.crop(src.getbbox())
    target_w = 660
    subject = subject.resize(
        (target_w, int(subject.height * target_w / subject.width)), Image.LANCZOS
    )
    px = int(W / 2 - subject.width / 2)
    py = 720 - subject.height

    # 接触阴影：主体 alpha 轮廓下移 + 模糊（不污染透明皿底）
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sh_alpha = subject.split()[3].point(lambda v: int(v * 0.20))
    sh.paste((88, 72, 50, 255), (px, py + 18), sh_alpha)
    sh = sh.filter(ImageFilter.GaussianBlur(22))
    canvas.alpha_composite(sh)
    canvas.alpha_composite(subject, (px, py))

    # 标题区
    draw_baseline(d, MARGIN, 806, name, f_name, INK)
    en = NAME_EN.get(name, "").upper()
    draw_baseline(d, MARGIN + 2, 862, en, f_en, INK2, 2.0)
    d.line([MARGIN, 898, W - MARGIN, 898], fill=(*RULE, 255), width=1)

    # 分类胶囊 + 厂商
    cat = meta.get("category", "")
    label = f"{cat} · {'ANIMAL' if cat == '动物肽' else 'PLANT'} PEPTIDE"
    lw = spaced_width(d, label, f_chip, 1.2)
    chip_w, chip_h = lw + 40, 48
    chip_x, chip_y = MARGIN, 916
    d.rounded_rectangle(
        [chip_x, chip_y, chip_x + chip_w, chip_y + chip_h], radius=24, fill=(228, 219, 202, 255)
    )
    draw_baseline(d, chip_x + 20, chip_y + 34, label, f_chip, INK2, 1.2)
    draw_baseline(d, chip_x + chip_w + 32, chip_y + 34, "山西原生肽科技有限公司", f_meta, INK3)

    # 粉末色卡（纯色块，无文字）
    sw = (984, 758, 1112, 878)
    d.rounded_rectangle(sw, radius=4, fill=(*powder, 255), outline=(0, 0, 0, 24), width=1)

    # 页脚
    d.line([MARGIN, 1096, W - MARGIN, 1096], fill=(*RULE, 255), width=1)
    draw_baseline(d, MARGIN, 1132, "来源：chinayuanshengtai.com · 产品中心", f_foot, INK3)
    right = "v1 · 1200×1200"
    rw = spaced_width(d, right, f_foot, 1.6)
    draw_baseline(d, W - MARGIN - rw, 1132, right, f_foot, INK3, 1.6)

    canvas.alpha_composite(layer)
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out, "PNG", optimize=True, compress_level=9)
    return {
        "name": name,
        "powder_hex": "#%02x%02x%02x" % powder,
        "out": str(out),
        "bytes": out.stat().st_size,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    names = [p["name"] for p in load_products()]
    targets = names if args.all else [args.product]
    for n in targets:
        if n not in names:
            raise SystemExit(f"未知产品：{n}")

    for n in targets:
        out = pathlib.Path(args.out) if args.out and not args.all else OUT_DIR / f"{n}_v1.png"
        info = render(n, names.index(n) + 1, len(names), out)
        print(json.dumps(info, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
