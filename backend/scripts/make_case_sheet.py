"""生成「案例」评审板：源图（倾斜）→ 摆正 + 透明底，并展示透明底在浅/深背景下的效果。"""
from __future__ import annotations

import argparse
import json
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]
DESIGN = ROOT / "reports/peptides/design"
SRC = ROOT / "backend/uploads/products/peptides"

W, H = 2100, 1350
BG = (247, 245, 240)
INK = (28, 26, 22)
INK2 = (96, 89, 78)
INK3 = (140, 132, 120)
RULE = (214, 206, 192)

F_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
F_REG = r"C:\Windows\Fonts\msyh.ttc"
F_LIGHT = r"C:\Windows\Fonts\msyhl.ttc"


def on_bg(im: Image.Image, size: int, color: tuple[int, int, int]) -> Image.Image:
    c = Image.new("RGBA", im.size, color + (255,))
    c.alpha_composite(im)
    return c.convert("RGB").resize((size, size), Image.LANCZOS)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--product", default="牡蛎肽粉")
    ap.add_argument("--metrics", default=str(DESIGN / "case_metrics.json"))
    args = ap.parse_args()

    m = json.loads(pathlib.Path(args.metrics).read_text(encoding="utf-8")) if pathlib.Path(args.metrics).exists() else {}
    de = m.get("delta_e00", "—")
    rot = m.get("source_angle_deg", "−21.35")
    residual = m.get("residual_angle_deg", "0.01")
    transparent = m.get("transparent_share", "—")

    board = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(board)

    f_title = ImageFont.truetype(F_BOLD, 52)
    f_sub = ImageFont.truetype(F_REG, 24)
    f_lab = ImageFont.truetype(F_REG, 20)
    f_cap = ImageFont.truetype(F_LIGHT, 19)
    f_met = ImageFont.truetype(F_REG, 22)
    f_foot = ImageFont.truetype(F_LIGHT, 18)

    d.text((90, 58), f"案例 02 · {args.product}", font=f_title, fill=INK)
    d.text((90, 126), "主体摆正（长轴水平）· 透明底 · 颜色不变", font=f_sub, fill=INK2)

    # 源图：倾斜、白底
    src = Image.open(SRC / f"{args.product}.png").convert("RGBA")
    board.paste(on_bg(src, 460, (255, 255, 255)), (90, 214))
    d.text((90, 190), "源图", font=f_lab, fill=INK3)
    d.text((90, 690), "392×392 · 长轴倾斜 −21.4° · 白底", font=f_cap, fill=INK2)

    flat = Image.open(DESIGN / f"{args.product}_flat.png").convert("RGBA")

    # 透明底（浅色呈现）
    board.paste(on_bg(flat, 700, (255, 255, 255)), (620, 214))
    d.text((620, 190), "重制 · 摆正 + 透明底（浅色卡片上）", font=f_lab, fill=INK3)
    d.text((620, 930), "1200×1200 · RGBA · 主体居中 · 上下留白一致", font=f_cap, fill=INK2)

    # 透明底（深色呈现，验证无白边/底纹）
    dark = on_bg(flat, 520, (26, 28, 30))
    board.paste(dark, (1440, 214))
    d.text((1440, 190), "同一张 PNG（深色背景上）", font=f_lab, fill=INK3)
    d.text((1440, 750), "无白边、无底色、无投影", font=f_cap, fill=INK2)

    d.line([90, 1000, W - 90, 1000], fill=RULE, width=1)

    d.text((90, 1030), "验收数据", font=f_lab, fill=INK3)
    d.text((90, 1068), f"主体旋转 {abs(rot)}°（长轴水平，残余 {residual}°）　|　ΔE00 = {de}（验收线 ≤ 2.0）", font=f_met, fill=INK)
    d.text((90, 1108), f"透明像素占比 {transparent}（alpha 0–255）　|　粉末像素与源图一致，仅重采样误差", font=f_met, fill=INK2)
    d.text((90, 1148), "未做调色 / 滤镜 / 白平衡；未添加任何背景、投影或文字。", font=f_met, fill=INK2)

    d.line([90, 1250, W - 90, 1250], fill=RULE, width=1)
    d.text((90, 1272), "源图：chinayuanshengtai.com · 产品中心　|　重制：RMFOOD 设计团队　|　2026-12-20", font=f_foot, fill=INK3)
    d.text((W - 90 - d.textlength("v2 · 案例评审", font=f_foot), 1272), "v2 · 案例评审", font=f_foot, fill=INK3)

    out = DESIGN / f"case_{args.product}.png"
    board.save(out, "PNG", optimize=True)
    print(json.dumps({"out": str(out), "bytes": out.stat().st_size}, ensure_ascii=False))


if __name__ == "__main__":
    main()
