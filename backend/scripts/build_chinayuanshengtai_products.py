#!/usr/bin/env python
"""把官网产品详情 API 的原始 JSON（reports/peptides/raw/<id>.json）整理成入库用的 products.json。

原始数据由采集环节从 https://chinayuanshengtai.com 的 prodetail 页面接口取得，
字段对应关系：
  data.title            → 产品名称
  data.description      → 产品概述（页面「产品概述」）
  data.content          → 产品应用（HTML 段落，形如「普通食品：饮料、…」）
  data.field.infoa_con  → 产品属性（HTML 段落）
  data.field.img_ori    → 列表主图（img_new 为悬浮图）
  data.field.report     → 检测报告图
  data.classid          → ["1"]=动物肽，["2"]=植物肽

只做结构化与去 HTML，不改写、不扩写、不翻译正文。
"""
from __future__ import annotations

import html
import json
import re
from datetime import datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = REPO_ROOT / "reports" / "peptides" / "raw"
OUT = REPO_ROOT / "reports" / "peptides" / "products.json"
SOURCE_PAGE = "https://chinayuanshengtai.com/product.html?id=0&c_id=3"

CLASS_MAP = {"1": "动物肽", "2": "植物肽"}

_TAG_RE = re.compile(r"<[^>]+>")


def html_paragraphs(raw_html: str | None) -> list[str]:
    """按 <p>/<br> 切段并去标签，保留原文。"""
    if not raw_html:
        return []
    text = re.sub(r"(?i)<br\s*/?>", "\n", raw_html)
    text = re.sub(r"(?i)</p\s*>", "\n", text)
    text = _TAG_RE.sub("", text)
    text = html.unescape(text)
    out: list[str] = []
    for line in text.splitlines():
        line = line.strip().strip("\u3000").strip()
        if line:
            out.append(line)
    return out


def parse_applications(raw_html: str | None) -> dict[str, str]:
    apps: dict[str, str] = {}
    for line in html_paragraphs(raw_html):
        m = re.match(r"^([^：:]{1,20})[：:]\s*(.+)$", line)
        if m:
            apps[m.group(1).strip()] = m.group(2).strip()
    return apps


def parse_attributes(raw_html: str | None) -> list[str]:
    attrs = []
    for line in html_paragraphs(raw_html):
        line = re.sub(r"^产品属性[：:]\s*", "", line).strip()
        if line:
            attrs.append(line)
    return attrs


def main() -> int:
    files = sorted(RAW_DIR.glob("*.json"), key=lambda p: int(p.stem))
    if len(files) != 11:
        raise SystemExit(f"raw 文件数异常：期望 11，实际 {len(files)}")

    products = []
    for path in files:
        payload = json.loads(path.read_text(encoding="utf-8"))
        data = payload.get("obj", {}).get("data", payload)
        pid = data["id"]
        name = data["title"].strip()
        classid = (data.get("classid") or ["1"])[0]
        field = data.get("field") or {}
        content_html = data.get("content") or ""
        report_html = field.get("report") or ""
        notes = []
        if "<img" in report_html.lower():
            notes.append("详情页含检测报告图片")
        if "<img" in content_html.lower():
            notes.append("详情页含产品介绍图")
        products.append(
            {
                "id": pid,
                "name": name,
                "category": CLASS_MAP.get(classid, "未分类"),
                "detail_url": f"https://chinayuanshengtai.com/prodetail.html?id={pid}",
                "title_check": name,
                "attributes": parse_attributes(field.get("infoa_con")),
                "overview": (data.get("description") or "").strip(),
                "applications": parse_applications(content_html),
                "notes": notes,
                "image_primary_url": (
                    f"https://chinayuanshengtai.com{field['img_ori']}" if field.get("img_ori") else None
                ),
                "image_hover_url": (
                    f"https://chinayuanshengtai.com{field['img_new']}" if field.get("img_new") else None
                ),
                "attribute_label": (field.get("infoa") or "").strip(),
            }
        )

    # 站点顺序：动物肽在前、植物肽在后
    products.sort(key=lambda p: (0 if p["category"] == "动物肽" else 1, p["id"]))

    out = {
        "source_page": SOURCE_PAGE,
        "extracted_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "source_note": "字段取自官网 prodetail 页面接口原始 JSON（reports/peptides/raw/），仅做去 HTML 与结构化，未改写正文。",
        "products": products,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"写出 {OUT}（{len(products)} 个产品）")
    for p in products:
        print(
            f"  id={p['id']:<3}{p['name']:<12}{p['category']}  "
            f"概述={len(p['overview'])}字 属性={len(p['attributes'])}条 应用={len(p['applications'])}组"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
