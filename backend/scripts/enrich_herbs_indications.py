# -*- coding: utf-8 -*-
"""task-8B 本草 tcm_herbs indications 主治富集（古籍【主治】抽取）。

来源：backend/data/ancient_books_md/ 三部用【主治】标记的典籍
  本草择要纲目（清·蒋介繁）、本草乘雅半偈（明·卢之颐）、本草纲目（明·李时珍）
结构：<药名>（出处）【释名】…【气味】…【主治】<主治文本>【发明】…【附方】
抽取【主治】到下一个【】标记（通常【发明】/【附方】/卷部头）之间的文本。

药名匹配：解析药名 → tcm_herbs.name；用 rmchm_herbs.alias/symmap_herbs.alias（逗号分隔）建
  别名→正名 映射兜底，提升匹配。

诚实补全：dry-run 默认，--apply 才写本地库；only-fill（只填 indications 为空，不覆盖已有）；
  标注典籍出处（写 source 备注列 source_url 追加 "古籍:xxx"）；真实典籍原文不伪造。
红线：本阶段只写本地 localhost，绝不碰生产。
"""
import argparse
import re
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
import psycopg2

DB = "postgresql://postgres:password@localhost:5432/rmfood"
BASE = Path(r"D:\RMFOODFP\backend\data\ancient_books_md")
BOOKS = {
    "本草择要纲目": "本草择要纲目-清-蒋介繁.md",
    "本草乘雅半偈": "本草乘雅半偈-明-卢之颐.md",
    "本草纲目":     "本草纲目-明-李时珍.md",
}

def extract_zhuzhi(path):
    """返回 {药名: 主治文本}。抽【主治】到下一个【或换行卷头之间的文本，药名取条目首token。"""
    text = Path(path).read_text(encoding="utf-8")
    out = {}
    for m in re.finditer(r"【主治】", text):
        start = m.end()
        # 主治文本 = 到下一个【标记 / 行首卷部头 / markdown标题(#) / 换行
        nxt = re.search(r"【[^】]{1,8}】|\n[^\n]{0,14}部第[一二三四五六七八九十百]+卷|\n#{1,6}\s|\n\s*\n", text[start:])
        seg = text[start: start + nxt.start()] if nxt else text[start: start+400]
        seg = re.sub(r"\s*\n\s*", "", seg).strip().strip("。")  # 段内换行拼接
        if not seg:
            continue
        # 药名：向前找最近的条目名（卷部头之后的首个短token）
        pre = text[max(0, m.start()-400): m.start()]
        name = None
        for line in reversed(pre.splitlines()):
            line = line.strip()
            if not line or re.match(r"^[^\n]{0,14}部第[一二三四五六七八九十百]+卷", line):
                continue
            if "【" in line:   # 药名行通常不含【；含【的是气味/释名等
                continue
            tok = re.split(r"[（(]", line)[0].strip()
            tok = re.sub(r"[《》\s]", "", tok)
            if 1 <= len(tok) <= 8:
                name = tok
                break
        if name and name not in out:
            out[name] = seg
    return out

def load_alias_map(cur):
    """别名->正名 映射（来自 rmchm/symmap alias，逗号分隔）。"""
    amap = {}
    for tbl in ("rmchm_herbs", "symmap_herbs"):
        cur.execute(f"SELECT name_cn, alias FROM {tbl} WHERE alias IS NOT NULL AND alias <> ''")
        for name_cn, alias in cur.fetchall():
            for a in re.split(r"[,，、]", alias):
                a = a.strip()
                if a:
                    amap.setdefault(a, name_cn)
    return amap

def main(apply):
    conn = psycopg2.connect(DB); cur = conn.cursor()
    # 目标本草（只补 indications 为空的）
    cur.execute("SELECT id, name FROM tcm_herbs WHERE indications IS NULL OR indications = ''")
    targets = {name: hid for hid, name in cur.fetchall()}
    alias_map = load_alias_map(cur)

    # 抽取三书，归并（择要>乘雅>纲目 优先级：先到先得，择要排第一）
    book_zhuzhi = {}
    stats = {}
    for label, fn in BOOKS.items():
        z = extract_zhuzhi(BASE / fn)
        stats[label] = len(z)
        for k, v in z.items():
            book_zhuzhi.setdefault(k, (label, v))

    # 匹配：正名 or 别名
    matched = {}
    alias_hits = 0
    for name, hid in targets.items():
        if name in book_zhuzhi:
            matched[hid] = (name, name, *book_zhuzhi[name])
        else:
            canon = alias_map.get(name)
            if canon and canon in book_zhuzhi:
                matched[hid] = (name, canon, *book_zhuzhi[canon])
                alias_hits += 1
    direct = len(matched) - alias_hits

    print("=== DRY-RUN 本草 indications 富集 ===")
    print(f"tcm_herbs 待补(indications空): {len(targets)}")
    print("抽取药名条目: " + ", ".join(f"{k}={v}" for k,v in stats.items()))
    print(f"匹配到本草: {len(matched)}  (正名直配 {direct} + 别名兜底 {alias_hits})")
    print(f"将填 indications: {len(matched)} 行  覆盖 {100*len(matched)/612:.0f}% (全表612)")
    print("\n抽样：")
    for hid, (name, canon, book, txt) in list(matched.items())[:5]:
        tag = f"(别名{canon})" if canon != name else ""
        print(f"  {name}{tag} 【{book}】: {txt[:60]}")

    if not apply:
        print("\n[DRY-RUN] 未写库。--apply 才写本地。")
        conn.close(); return

    # apply：only-fill，source_url 追加典籍出处
    cur.execute("BEGIN")
    for hid, (name, canon, book, txt) in matched.items():
        cur.execute(
            "UPDATE tcm_herbs SET indications=%s, "
            "source_url = CASE WHEN source_url IS NULL OR source_url='' THEN %s ELSE source_url||'，'||%s END "
            "WHERE id=%s AND (indications IS NULL OR indications='')",
            (txt, f"古籍:{book}", f"古籍:{book}", hid))
    conn.commit()
    cur.execute("SELECT count(*), count(indications) FROM tcm_herbs")
    t, ind = cur.fetchone()
    print(f"\n[APPLY] 已写本地。tcm_herbs indications 非空: {ind}/{t} ({100*ind/t:.0f}%)")
    conn.close()

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    main(a.apply)
