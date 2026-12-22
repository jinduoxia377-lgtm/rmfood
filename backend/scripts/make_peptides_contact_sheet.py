"""生成 11 个食源活性多肽产品图的对照总览（仅用于汇报展示，不参与入库）。"""
import json
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(r"D:\RMFOODFP")
IMG_DIR = ROOT / "backend/uploads/products/peptides"
OUT = ROOT / "reports/peptides/contact_sheet.png"

products = json.loads((ROOT / "reports/peptides/products.json").read_text(encoding="utf-8"))["products"]
names = [p["name"] for p in products]

COLS, CELL_W, CELL_H = 4, 300, 360
PAD, TITLE_H = 24, 84
rows = (len(names) + COLS - 1) // COLS
W = PAD * 2 + COLS * CELL_W + (COLS - 1) * 16
H = TITLE_H + rows * CELL_H + (rows - 1) * 16 + PAD

canvas = Image.new("RGB", (W, H), "#FFFFFF")
draw = ImageDraw.Draw(canvas)

font_title = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 26)
font_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 15)
font_name = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 18)

draw.text((PAD, 20), "食源活性多肽产品图鉴（11 项）", font=font_title, fill="#111111")
draw.text(
    (PAD, 54),
    "来源：山西原生肽科技有限公司官网产品中心 · 图片按产品名称命名 · 已入库 food_materials",
    font=font_sub,
    fill="#666666",
)

for idx, p in enumerate(products):
    r, c = divmod(idx, COLS)
    x = PAD + c * (CELL_W + 16)
    y = TITLE_H + r * (CELL_H + 16)

    draw.rounded_rectangle([x, y, x + CELL_W, y + CELL_H], radius=14, fill="#FAFAFA", outline="#E5E5E5")
    img = Image.open(IMG_DIR / f"{p['name']}.png").convert("RGBA")
    img.thumbnail((CELL_W - 40, CELL_W - 40), Image.LANCZOS)
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    bg.alpha_composite(img)
    canvas.paste(bg.convert("RGB"), (x + (CELL_W - img.width) // 2, y + 24))

    label = p["name"]
    tw = draw.textlength(label, font=font_name)
    draw.text((x + (CELL_W - tw) / 2, y + CELL_W - 4), label, font=font_name, fill="#1A1A1A")
    tag = f"{p['category']} · 392×392 PNG"
    tw2 = draw.textlength(tag, font=font_sub)
    draw.text((x + (CELL_W - tw2) / 2, y + CELL_W + 26), tag, font=font_sub, fill="#8A8A8A")

canvas.save(OUT, "PNG", optimize=True)
print(f"saved {OUT} ({W}x{H}, {OUT.stat().st_size} bytes)")
