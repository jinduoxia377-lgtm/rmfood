# -*- coding: utf-8 -*-
"""本草古籍数据清洗脚本（独立运行，不涉及 ChromaDB）

将 data/ancient_books/*.txt（GB18030/UTF-8 古典文本）清洗为带书名元信息的
Markdown 文档，输出到 backend/data/ancient_books_md/，供 RAG 导入使用。

清洗规则：
1. 编码识别：优先 UTF-8，失败回退 GB18030（项目内 42 部古籍均为 GB18030）。
2. 控制字符清理：仅保留 \\n / \\t，其余 C0 控制字符移除。
3. 行尾规整：\\r\\n / \\r → \\n。
4. 空行规整：保留原始段落分组（连续非空行视为同一段落，空行为段落分隔）。
5. 书名元信息：文件首部生成 ``# 《书名》（朝代·作者）`` 一级标题及来源说明。
6. 章节结构保留：将「疑似标题」的短行（《卷名》/「××部」「卷第一」等）
   转换为 Markdown 二级标题（##），便于 RAG 分块时记录 section。
7. 幂等：输出目录按规范化文件名写入，重复运行直接覆盖。

用法（backend 目录）：
    venv/Scripts/python.exe scripts/import_ancient_books.py
    venv/Scripts/python.exe scripts/import_ancient_books.py --source-dir D:\\RMFOODFP\\data\\ancient_books --output-dir D:\\RMFOODFP\\backend\\data\\ancient_books_md
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# 控制台输出 UTF-8（避免 Windows GBK 控制台对中文报 UnicodeEncodeError）
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent

# 原始文件名中的时间戳后缀（如 _20210525211842）
_TIMESTAMP_RE = re.compile(r"_\d{8,}$")

# 文件名格式：书名-朝代-作者.txt（朝代可为空，如 本草简要方--张宗祥.txt）
_FILENAME_RE = re.compile(r"^(?P<title>.+?)-(?P<dynasty>[^-]*)-(?P<author>[^-]+)$")

# 控制字符：保留 \n(0x0A) 与 \t(0x09)
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

# 疑似标题行：允许《》等书名号包裹，或中文短行以 部/卷/篇/集/章/序/跋/赞/录/例/品/门/类 结尾，
# 或“卷第一/卷之一/卷上”等卷次。不含句读标点，避免把正文短句误判。
_HEADING_RE = re.compile(
    r"^(?:"
    r"[《「『【][^」』】》]{1,40}[」』】》]"                       # 《上卷》《本草纲目》原序（整体书名号）
    r"|[《「『【」』】》\u4e00-\u9fff·]{1,40}[部卷篇集章序跋赞录例品门类]"  # 玉石部上品/草部/序/进《本草纲目》疏
    r"|卷[之第]?[一二三四五六七八九十百千万0-9０-９]+"            # 卷第一 / 卷上 / 卷1
    r")$"
)


def parse_filename(filename: str) -> dict:
    """从原始文件名解析书名/朝代/作者。

    例：
      本草纲目-明-李时珍.txt        → title=本草纲目 dynasty=明 author=李时珍
      本草简要方--张宗祥.txt        → title=本草简要方 dynasty=  author=张宗祥
      新修本草-唐-苏敬_20210525211842.txt → title=新修本草 dynasty=唐 author=苏敬
    """
    stem = filename[:-4] if filename.lower().endswith(".txt") else filename
    stem = _TIMESTAMP_RE.sub("", stem)
    m = _FILENAME_RE.match(stem)
    if m:
        return {
            "original_file": filename,
            "stem": stem,
            "title": m.group("title").strip(),
            "dynasty": m.group("dynasty").strip(),
            "author": m.group("author").strip(),
        }
    # 无法按「书名-朝代-作者」解析时，整名作为书名兜底
    return {
        "original_file": filename,
        "stem": stem,
        "title": stem,
        "dynasty": "",
        "author": "",
    }


def build_display_name(meta: dict) -> str:
    """生成展示名：《本草纲目》（明·李时珍）；朝代为空时《本草简要方》（张宗祥）。"""
    title = meta["title"]
    if meta["dynasty"] and meta["author"]:
        return f"《{title}》（{meta['dynasty']}·{meta['author']}）"
    if meta["author"]:
        return f"《{title}》（{meta['author']}）"
    return f"《{title}》"


def decode_text(raw: bytes) -> str:
    """解码：优先 UTF-8（含 BOM），失败回退 GB18030。"""
    for enc in ("utf-8-sig", "utf-8"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("gb18030", errors="replace")


def clean_text(text: str) -> str:
    """清理控制字符并规整行尾。"""
    text = _CONTROL_CHARS_RE.sub("", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    return text


def is_heading_line(line: str) -> bool:
    """判断是否疑似章节标题。"""
    if not line or len(line) > 40:
        return False
    if any(ch in line for ch in "。！？；，、：·．,.;:!?"):
        return False
    if re.fullmatch(r"[0-9０-９]+", line):
        return False
    return bool(_HEADING_RE.match(line))


def convert_to_markdown(text: str, meta: dict) -> str:
    """清洗后的文本 → Markdown（保留段落分组 + 标题转换 + 书名元信息头）。"""
    lines = text.splitlines()

    # 去掉文件开头的书名行（如「神农本草经」「本草纲目 明 李时珍」「滇南本草　兰茂」）
    title = meta["title"]
    body = []
    dropped_title = False
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if not dropped_title and len(s) <= 40 and title in s.replace("\u3000", " ").replace("  ", " "):
            dropped_title = True
            continue
        body.append(s)

    # 按原始段落分组输出（空行分隔；连续非空行保持 \n 连接）
    md_lines: list[str] = []
    prev_blank = True
    for line in body:
        if not line:
            prev_blank = True
            continue
        if prev_blank and md_lines:
            md_lines.append("")
        if is_heading_line(line):
            md_lines.append(f"## {line}")
        else:
            md_lines.append(line)
        prev_blank = False

    content = "\n".join(md_lines).strip()

    header_lines = [
        f"# {build_display_name(meta)}",
        "",
        f"> 本草古籍 · 朝代：{meta['dynasty'] or '不详'} · 作者：{meta['author'] or '佚名'} · 原始文件：{meta['original_file']}",
        "",
        "",
    ]
    return "\n".join(header_lines) + content + "\n"


def estimate_chunks(text: str, chunk_size: int = 800) -> int:
    """粗略估算分块数（供报告统计，实际以 document_processor 为准）。"""
    if not text.strip():
        return 0
    paras = [p for p in re.split(r"\n{2,}", text) if p.strip()]
    total = 0
    current = 0
    for p in paras:
        if len(p) > chunk_size * 1.5:
            total += max(1, len(p) // chunk_size)
            continue
        if current + len(p) > chunk_size * 1.5:
            total += 1
            current = len(p)
        else:
            current += len(p)
    if current:
        total += 1
    return total


def process_book(src: Path, output_dir: Path) -> dict:
    """清洗单本古籍并写入 Markdown，返回统计信息。"""
    raw = src.read_bytes()
    text = decode_text(raw)
    cleaned = clean_text(text)
    meta = parse_filename(src.name)
    markdown = convert_to_markdown(cleaned, meta)

    normalized = meta["stem"]
    md_filename = f"{normalized}.md"
    source = f"ancient/{md_filename}"
    md_path = output_dir / md_filename
    md_path.write_text(markdown, encoding="utf-8")

    return {
        "original_file": src.name,
        "md_file": md_filename,
        "source": source,
        "title": meta["title"],
        "dynasty": meta["dynasty"],
        "author": meta["author"],
        "display_name": build_display_name(meta),
        "characters": len(markdown),
        "lines": markdown.count("\n") + 1,
        "estimated_chunks": estimate_chunks(markdown),
        "output_path": str(md_path),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="本草古籍数据清洗 → Markdown")
    ap.add_argument("--source-dir", type=str, default=str(PROJECT_ROOT / "data" / "ancient_books"),
                    help="古籍 txt 目录（默认 data/ancient_books）")
    ap.add_argument("--output-dir", type=str, default=str(BACKEND_DIR / "data" / "ancient_books_md"),
                    help="Markdown 输出目录（默认 backend/data/ancient_books_md）")
    ap.add_argument("--manifest", type=str,
                    default=str(BACKEND_DIR / "data" / "ancient_books_md" / "ancient_books_manifest.json"),
                    help="清单 JSON 输出路径")
    args = ap.parse_args()

    source_dir = Path(args.source_dir)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    txt_files = sorted(source_dir.glob("*.txt"))
    if not txt_files:
        print(f"[FAIL] 未在 {source_dir} 找到任何 .txt 文件")
        return 2

    print("=== 本草古籍清洗开始 ===")
    print(f"源目录 : {source_dir}")
    print(f"输出目录: {output_dir}")
    print(f"发现 {len(txt_files)} 个 txt 文件\n")

    manifest = []
    total_chars = 0
    total_chunks_est = 0
    for i, src in enumerate(txt_files, 1):
        try:
            info = process_book(src, output_dir)
            manifest.append(info)
            total_chars += info["characters"]
            total_chunks_est += info["estimated_chunks"]
            print(f"[{i:2d}/{len(txt_files)}] {info['original_file']}")
            print(f"       → {info['md_file']}  ({info['characters']} 字符, 约 {info['estimated_chunks']} 块)")
        except Exception as e:  # noqa: BLE001
            print(f"[{i:2d}/{len(txt_files)}] [FAIL] {src.name}: {e}")

    # 写清单
    manifest_path = Path(args.manifest)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(
        json.dumps({"total_books": len(manifest), "total_characters": total_chars,
                    "total_estimated_chunks": total_chunks_est, "books": manifest},
                   ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print("\n=== 清洗完成 ===")
    print(f"成功: {len(manifest)}/{len(txt_files)} 本")
    print(f"总字符: {total_chars}")
    print(f"估算分块: {total_chunks_est}")
    print(f"清单: {manifest_path}")
    return 0 if len(manifest) == len(txt_files) else 1


if __name__ == "__main__":
    raise SystemExit(main())
