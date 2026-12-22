"""食源活性多肽「肽粉产品图」公开网络采集器（团队共享工具）。

对 reports/peptides/images/entries.json 里的辞条逐条：
  1) 用百度图片搜索检索（多组检索词，按顺序回退）；
  2) 下载候选图，统一缩放到长边 ≤1400 并转 JPEG（体积可控、便于处理）；
  3) 计算白底占比、边框均匀度、长宽比、分辨率评分；平均哈希去重；
  4) 落盘到 reports/peptides/images/candidates/<编号>/，生成联系表 sheet.png。

只做「采集 + 打分 + 出联系表」，不选图、不改任何产品资源与数据库。
选图由 scout 在联系表上人工复核后写入 reports/peptides/images/picks/<编号>.json。

用法：
  python backend/scripts/collect_peptide_images.py --group plant
  python backend/scripts/collect_peptide_images.py --codes LP-01,LP-02 --per-entry 10
"""
from __future__ import annotations

import argparse
import io
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
ENTRIES = ROOT / "reports/peptides/images/entries.json"
BASE = ROOT / "reports/peptides/images"
CAND = BASE / "candidates"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124 Safari/537.36"
)
GROUP_IDS = {
    "milk": {"milk"},
    "plant": {"plant"},
    "animal": {"animal"},
    "aquatic": {"aquatic"},
    "other": {"other"},
}
MAX_BYTES = 8 * 1024 * 1024
MIN_SIDE = 320
MAX_SIDE = 1400


def log(msg: str) -> None:
    print(msg, flush=True)


def queries_for(entry: dict) -> list[str]:
    """检索词：特例优先，其余按「肽粉/白底/实拍」组合。"""
    if entry.get("queries"):
        base = list(entry["queries"])
    else:
        name = entry["name"]
        base = [f"{name}粉", f"{name}肽粉", f"{name}粉 白底", f"{name} 粉末 实拍", name]
    return base


def baidu_urls(query: str) -> list[dict]:
    url = (
        "https://image.baidu.com/search/acjson?tn=resultjson_com&ipn=rj&word="
        + urllib.parse.quote(query)
        + "&pn=0&rn=30"
    )
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Referer": "https://image.baidu.com/",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9",
        },
    )
    raw = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")

    items: list[dict] = []
    try:
        payload = json.loads(raw)
        for row in payload.get("data") or []:
            if not isinstance(row, dict):
                continue
            u = row.get("middleURL") or row.get("thumbURL")
            if u:
                items.append({"url": u.replace("\\/", "/"), "title": row.get("fromPageTitleEnc") or ""})
    except Exception:
        urls = [m.group(2).replace("\\/", "/") for m in re.finditer(r'"(middleURL|thumbURL)":"(.*?)"', raw)]
        titles = [m.group(1) for m in re.finditer(r'"fromPageTitleEnc":"(.*?)"', raw)]
        for i, u in enumerate(urls):
            items.append({"url": u, "title": titles[i] if i < len(titles) else ""})

    seen: set[str] = set()
    out: list[dict] = []
    for it in items:
        u = it["url"]
        if not u.startswith("http") or u in seen:
            continue
        seen.add(u)
        out.append(it)
    return out


def download(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://image.baidu.com/"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = resp.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValueError("too large")
    if len(data) < 3000:
        raise ValueError("too small")
    return data


def metrics(im) -> dict:
    """边框近白占比 + 边框颜色均匀度（均匀背景更利于去背）。"""
    import numpy as np

    im = im.convert("RGB")
    w, h = im.size
    ix, iy = max(1, int(w * 0.03)), max(1, int(h * 0.03))
    strips = [
        np.asarray(im.crop((ix, iy, w - ix, iy + 4))),
        np.asarray(im.crop((ix, h - iy - 4, w - ix, h - iy))),
        np.asarray(im.crop((ix, iy, ix + 4, h - iy))),
        np.asarray(im.crop((w - ix - 4, iy, w - ix, h - iy))),
    ]
    px = np.concatenate([s.reshape(-1, 3) for s in strips], axis=0).astype(np.float32)
    near_white = float(np.mean((px > 232).all(axis=1)))
    std = float(np.mean(px.std(axis=0)))
    uniformity = max(0.0, 1.0 - min(std, 60.0) / 60.0)
    return {"white": round(near_white, 3), "uniformity": round(uniformity, 3), "border_std": round(std, 1)}


def ahash(im) -> int:
    from PIL import Image

    g = im.convert("L").resize((8, 8), Image.BILINEAR)
    px = list(g.getdata())
    avg = sum(px) / len(px)
    bits = 0
    for i, v in enumerate(px):
        if v > avg:
            bits |= 1 << i
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def score_candidate(w: int, h: int, m: dict) -> float:
    side = min(w, h)
    res = min(side, 1400) / 1400.0
    aspect = min(w, h) / max(w, h)
    return round(0.40 * m["white"] + 0.25 * m["uniformity"] + 0.20 * res + 0.15 * aspect, 4)


def build_sheet(entry_dir: pathlib.Path, candidates: list[dict], cols: int = 4) -> pathlib.Path | None:
    from PIL import Image, ImageDraw

    if not candidates:
        return None
    thumb = 280
    rows = (len(candidates) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (thumb + 12), rows * (thumb + 34)), "white")
    draw = ImageDraw.Draw(sheet)
    for idx, cand in enumerate(candidates):
        x = (idx % cols) * (thumb + 12) + 6
        y = (idx // cols) * (thumb + 34) + 6
        try:
            im = Image.open(entry_dir / cand["file"]).convert("RGB")
            im.thumbnail((thumb, thumb))
            sheet.paste(im, (x + (thumb - im.width) // 2, y + (thumb - im.height) // 2))
        except Exception:
            draw.rectangle([x, y, x + thumb, y + thumb], outline="red")
        draw.text(
            (x, y + thumb + 4),
            f"#{idx} {cand['w']}x{cand['h']} w={cand['white']:.2f} u={cand['uniformity']:.2f}",
            fill="black",
        )
    out = entry_dir / "sheet.png"
    sheet.save(out)
    return out


def collect_entry(entry: dict, per_entry: int) -> dict:
    from PIL import Image

    code = entry["code"]
    entry_dir = CAND / code
    entry_dir.mkdir(parents=True, exist_ok=True)
    for old in entry_dir.glob("*"):
        if old.is_file():
            old.unlink()

    candidates: list[dict] = []
    hashes: list[int] = []
    used_urls: set[str] = set()

    for q in queries_for(entry):
        if len(candidates) >= per_entry:
            break
        try:
            hits = baidu_urls(q)
        except Exception as exc:  # noqa: BLE001
            log(f"  [{code}] 检索失败 {q}: {type(exc).__name__}")
            continue
        for hit in hits:
            if len(candidates) >= per_entry:
                break
            u = hit["url"]
            if u in used_urls:
                continue
            used_urls.add(u)
            try:
                data = download(u)
                im = Image.open(io.BytesIO(data))
                im.load()
                if min(im.size) < MIN_SIDE:
                    continue
                im = im.convert("RGBA" if im.mode in ("RGBA", "LA") else "RGB")
                if max(im.size) > MAX_SIDE:
                    ratio = MAX_SIDE / max(im.size)
                    im = im.resize((round(im.size[0] * ratio), round(im.size[1] * ratio)), Image.LANCZOS)
                h = ahash(im)
                if any(hamming(h, prev) <= 3 for prev in hashes):
                    continue
                hashes.append(h)
                m = metrics(im)
                idx = len(candidates)
                dest = entry_dir / f"{idx:02d}.jpg"
                if im.mode == "RGBA":
                    bg = Image.new("RGB", im.size, "white")
                    bg.paste(im, mask=im.split()[3])
                    im = bg
                im.convert("RGB").save(dest, "JPEG", quality=92)
                candidates.append(
                    {
                        "file": dest.name,
                        "url": u,
                        "title": hit.get("title", "")[:120],
                        "w": im.size[0],
                        "h": im.size[1],
                        "bytes": dest.stat().st_size,
                        **m,
                        "score": score_candidate(im.size[0], im.size[1], m),
                        "query": q,
                    }
                )
            except Exception:
                continue
        time.sleep(0.5)

    candidates.sort(key=lambda c: c["score"], reverse=True)
    # 排序后重命名：先挪 tmp_ 再落最终名，避免同名覆盖
    for i, c in enumerate(candidates):
        src = entry_dir / c["file"]
        tmp = entry_dir / f"tmp_{i:02d}.jpg"
        src.rename(tmp)
        c["file"] = tmp.name
    for i, c in enumerate(candidates):
        tmp = entry_dir / c["file"]
        new = entry_dir / f"{i:02d}.jpg"
        tmp.rename(new)
        c["file"] = new.name

    sheet = build_sheet(entry_dir, candidates)
    manifest = {
        "code": code,
        "name": entry["name"],
        "category": entry["categoryId"],
        "queries": queries_for(entry),
        "candidates": candidates,
        "sheet": str(sheet.relative_to(ROOT)) if sheet else None,
    }
    (entry_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"  [{code}] {entry['name']}: {len(candidates)} 候选, top={candidates[0]['score'] if candidates else '-'}")
    return {"code": code, "name": entry["name"], "candidates": len(candidates)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", default=None, choices=sorted(GROUP_IDS))
    ap.add_argument("--codes", default=None, help="逗号分隔的辞条编号")
    ap.add_argument("--per-entry", type=int, default=10)
    ap.add_argument("--include-existing", action="store_true")
    args = ap.parse_args()

    spec = json.loads(ENTRIES.read_text(encoding="utf-8"))
    entries = spec["entries"]
    if args.codes:
        wanted = {c.strip() for c in args.codes.split(",") if c.strip()}
        entries = [e for e in entries if e["code"] in wanted]
    elif args.group:
        entries = [e for e in entries if e["categoryId"] in GROUP_IDS[args.group]]
    if not args.include_existing:
        entries = [e for e in entries if not e["existingImage"]]

    log(f"采集 {len(entries)} 条辞条，每条最多 {args.per_entry} 张候选")
    summary = []
    for entry in entries:
        summary.append(collect_entry(entry, args.per_entry))
    log(json.dumps({"done": len(summary), "total_candidates": sum(s["candidates"] for s in summary)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
