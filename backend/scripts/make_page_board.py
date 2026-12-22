"""生成「已接入页面」的验收板：真实 hero 截图 + 尺寸阶梯 + 11 条 ΔE00 表。"""
from __future__ import annotations

import datetime
import json
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
D = ROOT / "reports/peptides/design"

W, H = 2100, 1150
BG = (248, 250, 252)
INK = (15, 23, 42)
INK2 = (71, 85, 105)
INK3 = (148, 163, 184)
OK = (22, 101, 52)
RULE = (226, 232, 240)

F_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
F_REG = r"C:\Windows\Fonts\msyh.ttc"
F_LIGHT = r"C:\Windows\Fonts\msyhl.ttc"
F_MONO = r"C:\Windows\Fonts\consola.ttf"


def hero(path: pathlib.Path) -> Image.Image:
    """只保留 hero 区域（去掉导航条与下方正文）"""
    im = Image.open(path).convert("RGB")
    return im.crop((0, 100, im.width, min(im.height, 372)))


def main() -> None:
    verify = json.loads((D / "plate_verify.json").read_text(encoding="utf-8"))

    board = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(board)
    f_title = ImageFont.truetype(F_BOLD, 48)
    f_sub = ImageFont.truetype(F_REG, 22)
    f_lab = ImageFont.truetype(F_REG, 19)
    f_cap = ImageFont.truetype(F_LIGHT, 17)
    f_met = ImageFont.truetype(F_REG, 18)
    f_mono = ImageFont.truetype(F_MONO, 17)

    d.text((70, 46), "已接入页面 · 7 条辞条 hero 图位验收", font=f_title, fill=INK)
    d.text(
        (70, 110),
        "白底标本位 · 4:3 · 粉末 ΔE00 ≤ 0.36（验收线 2.0）· 33 张 WebP · 前端已接入 · 数据库 11/11 已回填 · 检索 11/11 可达",
        font=f_sub,
        fill=INK2,
    )

    # ── 行 1：两个极端 ──────────────────────────────
    y1 = 160
    for code, label, x in [
        ("LP-22", "牡蛎肽粉（暖黄 · 对比最强）", 70),
        ("LP-45", "白蛋白肽粉（近白 · 最易糊进底里）", 1090),
    ]:
        d.text((x, y1 - 4), label, font=f_lab, fill=INK3)
        im = hero(D / f"_live_hero_{code}.png")
        im = im.resize((1010, round(im.height * 1010 / im.width)), Image.LANCZOS)
        d.rectangle([x - 1, y1 + 27, x + im.width + 1, y1 + 28 + im.height], outline=RULE)
        board.paste(im, (x, y1 + 28))
    row1_h = round(hero(D / "_live_hero_LP-22.png").height * 1010 / 1440)

    # ── 行 2：尺寸阶梯 ──────────────────────────────
    y2 = y1 + 28 + row1_h + 52
    d.line([70, y2 - 22, W - 70, y2 - 22], fill=RULE, width=1)
    d.text((70, y2 - 10), "同一母版派生（hero 三档断点 + 列表卡）", font=f_lab, fill=INK3)

    plate = Image.open(D / "牡蛎肽粉_plate_4x3.png").convert("RGB")
    plate1 = Image.open(D / "牡蛎肽粉_plate_1x1.png").convert("RGB")
    ladder = [
        (plate, 320, 240, "hero ≥1024"),
        (plate, 200, 150, "hero ≤1024"),
        (plate, 128, 96, "hero ≤640"),
        (plate1, 72, 72, "列表卡 @2x"),
        (plate1, 56, 56, "列表卡"),
    ]
    x = 70
    for src, w, h, label in ladder:
        im = src.resize((w, h), Image.LANCZOS)
        d.rectangle([x - 1, y2 + 24, x + w + 1, y2 + 25 + h], outline=RULE)
        board.paste(im, (x, y2 + 25))
        d.text((x, y2 + 25 + h + 12), f"{w}×{h}", font=f_cap, fill=INK2)
        d.text((x, y2 + 25 + h + 36), label, font=f_cap, fill=INK3)
        x += w + 50

    # ── 行 3：ΔE00 表（双列）────────────────────────
    y3 = y2 + 25 + 240 + 96
    d.line([70, y3 - 22, W - 70, y3 - 22], fill=RULE, width=1)
    d.text((70, y3 - 10), "11 个产品色彩复验（源图 → 标本位图，CIEDE2000）", font=f_lab, fill=INK3)

    rows = sorted(verify["rows"], key=lambda r: -r["4x3"]["delta_e00"])
    cols = [rows[:6], rows[6:]]
    for ci, chunk in enumerate(cols):
        tx = 70 + ci * 1010
        ty = y3 + 22
        for head, off in [("产品", 0), ("4:3", 300), ("1:1", 380), ("WebP", 460)]:
            d.text((tx + off, ty), head, font=f_cap, fill=INK3)
        ty += 26
        for r in chunk:
            d.text((tx, ty), r["product"], font=f_met, fill=INK)
            d.text((tx + 300, ty), f'{r["4x3"]["delta_e00"]:.3f}', font=f_mono, fill=OK)
            d.text((tx + 380, ty), f'{r["1x1"]["delta_e00"]:.3f}', font=f_mono, fill=OK)
            d.text((tx + 460, ty), f'{r["4x3"]["web_bytes"] // 1024} KB', font=f_mono, fill=INK2)
            ty += 25

    d.line([70, H - 76, W - 70, H - 76], fill=RULE, width=1)
    d.text(
        (70, H - 54),
        f"源图：chinayuanshengtai.com　|　图底 #FFFFFF + 接触阴影 10% + 皿宽 82%　|　未做调色 / 滤镜 / 锐化　|　{datetime.date.today().isoformat()}",
        font=f_cap,
        fill=INK3,
    )

    out = D / "case_page_LP22.png"
    board.save(out, "PNG", optimize=True)
    print(out, out.stat().st_size)


if __name__ == "__main__":
    main()
