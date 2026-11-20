"""术语库存量数据富化器（溯源 / 拼音 / 同义变体），幂等、可干跑。

三项能力相互独立，可单独执行：

    # 1) 分类级溯源回填（source 为空的条目）
    python backend/scripts/enrich_terminology_terms.py --source --apply

    # 2) 拼音与首字母回填（仅对"读音安全"的条目，多音字疑难条目跳过并列出）
    python backend/scripts/enrich_terminology_terms.py --pinyin --apply

    # 3) term_en 重复组生成同义变体（增量，不删除任何术语）
    python backend/scripts/enrich_terminology_terms.py --variants --apply

    # 全量干跑
    python backend/scripts/enrich_terminology_terms.py --source --pinyin --variants

设计原则
--------
* **不覆盖**：只填 `NULL`/空字符串字段；已有内容一律保留。
* **不删除**：重复 term_en 只增量写入 `term_variants`，不删除 `terms` 行
  （`term_validations.matched_term_id` 等外键仍指向原行）。
* **可审计**：所有跳过/写入项落 `backend/reports/terminology-enrich-report.json`。
* **专业审慎**：拼音仅对已收录读音的条目生成，多音字疑难条目跳过待人工确认，
  避免"白术=bái shù"这类专业错误进入生产库。
"""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import psycopg2

ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "backend" / "reports" / "terminology-enrich-report.json"

DSN = dict(
    host=os.getenv("RMFOOD_DB_HOST", "localhost"),
    dbname=os.getenv("RMFOOD_DB_NAME", "rmfood"),
    user=os.getenv("RMFOOD_DB_USER", "postgres"),
    password=os.getenv("RMFOOD_DB_PASSWORD", "password"),
    port=int(os.getenv("RMFOOD_DB_PORT", "5432")),
)

# 分类级溯源映射（诚实标注：不是逐条考据，而是按分类的权威出处归属）
CATEGORY_SOURCE: Dict[str, str] = {
    "补气药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "补血药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "活血祛瘀药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "清热解毒药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "解表药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "温里药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "理气药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "消食化湿药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "安神药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "祛风湿药": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "中药材": "《中国药典》2025年版一部；《中华本草》（分类级溯源，待逐条校核）",
    "中药分类": "《中药学》（全国中医药行业高等教育规划教材）（分类级溯源，待逐条校核）",
    "中药功效": "《中药学》（全国中医药行业高等教育规划教材）（分类级溯源，待逐条校核）",
    "中药药性": "《中药学》四气五味归经理论；《中国药典》2025年版一部（分类级溯源，待逐条校核）",
    "中药方剂": "《方剂学》（全国中医药行业高等教育规划教材）；《中国药典》2025年版一部（分类级溯源，待逐条校核）",
    "中医基础理论": "《中医基础理论》（全国中医药行业高等教育规划教材）（分类级溯源，待逐条校核）",
    "药食同源": "《按照传统既是食品又是中药材的物质目录》（国家卫生健康委员会）（分类级溯源，待逐条校核）",
    "多肽基础": "《生物化学》（规划教材）；肽科学与技术综述（分类级溯源，待逐条校核）",
    "多肽化学": "《生物化学》（规划教材）；肽科学与技术综述（分类级溯源，待逐条校核）",
    "多肽结构": "《生物化学》（规划教材）；蛋白质结构数据库 UniProt/PDB（分类级溯源，待逐条校核）",
    "多肽分析": "《分析化学》与质谱/色谱方法学共识（分类级溯源，待逐条校核）",
    "多肽制备": "《生物分离工程》；固相合成与酶解制备方法学（分类级溯源，待逐条校核）",
    "多肽功能": "肽功能研究文献综述（分类级溯源，待逐条校核）",
    "多肽生物活性": "肽生物活性研究文献综述（分类级溯源，待逐条校核）",
    "氨基酸缩写": "IUPAC 氨基酸命名与三字母/单字母缩写规范（分类级溯源，待逐条校核）",
    "食源多肽": "食源性肽研究文献综述；GB 31645 等相关标准（分类级溯源，待逐条校核）",
    "食品包装": "GB 4806 系列食品接触材料标准（分类级溯源，待逐条校核）",
    "食品安全基础": "《中华人民共和国食品安全法》；GB 2760/2761/2762/2763（分类级溯源，待逐条校核）",
    "食品标准": "食品安全国家标准体系（GB 系列）（分类级溯源，待逐条校核）",
    "食品检测": "GB 5009 系列理化检验方法（分类级溯源，待逐条校核）",
    "食品法规": "《中华人民共和国食品安全法》及配套规章（分类级溯源，待逐条校核）",
    "食品流通": "《食品经营许可管理办法》等流通监管规章（分类级溯源，待逐条校核）",
    "食品添加剂": "GB 2760《食品安全国家标准 食品添加剂使用标准》（分类级溯源，待逐条校核）",
    "食品生产": "GB 14881《食品安全国家标准 食品生产通用卫生规范》（分类级溯源，待逐条校核）",
    "食品监管": "市场监督管理总局食品监管规章体系（分类级溯源，待逐条校核）",
    "食品营养": "GB 28050《食品安全国家标准 预包装食品营养标签通则》；《中国食物成分表》第6版（分类级溯源，待逐条校核）",
}

# 中医多音字固定读音（避免 白术=bái shù 这类错误）；值为该词的逐字拼音（带声调）
PHRASE_PINYIN: Dict[str, str] = {
    "白术": "bái zhú", "苍术": "cāng zhú", "莪术": "é zhú", "川芎": "chuān xiōng",
    "阿胶": "ē jiāo", "桔梗": "jié gěng", "栀子": "zhī zǐ", "枸杞": "gǒu qǐ",
    "枸杞子": "gǒu qǐ zǐ", "白芍": "bái sháo", "赤芍": "chì sháo", "芍药": "sháo yào",
    "薤白": "xiè bái", "荸荠": "bí qi", "栝楼": "guā lóu", "菝葜": "bá qiā",
    "菟丝子": "tú sī zǐ", "蒺藜": "jí lí", "藜芦": "lí lú", "白及": "bái jí",
    "白芨": "bái jī", "肉苁蓉": "ròu cōng róng", "藿香": "huò xiāng", "香薷": "xiāng rú",
    "萹蓄": "biān xù", "秦艽": "qín jiāo", "厚朴": "hòu pò", "黄柏": "huáng bò",
    "黄檗": "huáng bò", "荜茇": "bì bō", "荜澄茄": "bì chéng qié", "诃子": "hē zǐ",
    "没药": "mò yào", "乳香": "rǔ xiāng", "薄荷": "bò he", "大腹皮": "dà fù pí",
    "枳壳": "zhǐ qiào", "枳实": "zhǐ shí", "龟甲": "guī jiǎ", "龟板": "guī bǎn",
    "鳖甲": "biē jiǎ", "蛤蚧": "gé jiè", "蛤壳": "gé ké", "桑螵蛸": "sāng piāo xiāo",
    "豨莶草": "xī xiān cǎo", "豨莶": "xī xiān", "槟榔": "bīng láng", "香附": "xiāng fù",
    "苏叶": "sū yè", "紫苏": "zǐ sū", "桔红": "jié hóng", "橘红": "jú hóng",
    "地黄": "dì huáng", "熟地黄": "shú dì huáng", "牛膝": "niú xī", "石斛": "shí hú",
    "萆薢": "bì xiè", "通草": "tōng cǎo", "木通": "mù tōng", "灯心草": "dēng xīn cǎo",
    "罂粟壳": "yīng sù ké", "芡实": "qiàn shí", "薏苡仁": "yì yǐ rén", "薏苡": "yì yǐ",
    "薯蓣": "shǔ yù", "山药": "shān yào", "石菖蒲": "shí chāng pú", "菖蒲": "chāng pú",
    "徐长卿": "xú cháng qīng", "威灵仙": "wēi líng xiān", "豨签草": "xī qiān cǎo",
}

# 读音存疑字符：命中且未被 PHRASE_PINYIN 覆盖时，跳过自动拼音并列入人工待办
RISKY_CHARS = set("术芎参芪芩蒡桔栀枸芍薤荠栝薢苈菀芡苡蓣阿柽藁芫荽扁荜茇菝葜蕺蓟藿芤菟蒺藜芨苘蓼薷苁蓉橘朴柏檗诃没乳薄壳贾蛸莶槟苏橘窖")


def _load_pypinyin():
    try:
        from pypinyin import Style, lazy_pinyin  # noqa: PLC0415
        return lazy_pinyin, Style
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"[enrich] 未安装 pypinyin，无法生成拼音：{exc}") from exc


def build_pinyin(term: str) -> Tuple[Optional[str], Optional[str], str]:
    """返回 (pinyin, pinyin_abbr, 跳过原因)。"""
    if term in PHRASE_PINYIN:
        full = PHRASE_PINYIN[term]
        abbr = "".join(part[0].upper() for part in full.split())
        return full, abbr, ""

    uncovered = [ch for ch in term if ch in RISKY_CHARS]
    if uncovered:
        return None, None, f"多音字存疑：{''.join(uncovered)}"

    lazy_pinyin, style = _load_pypinyin()
    syllables = lazy_pinyin(term, style=style.TONE, errors="default")
    if not syllables or any(s.isascii() and not s.isalpha() for s in syllables):
        return None, None, "含无法注音字符"
    full = " ".join(syllables)
    abbr = "".join(s[0].upper() for s in syllables if s)
    return full, abbr, ""


def cmd_source(cur, apply: bool) -> dict:
    cur.execute(
        """
        SELECT t.id, t.term, c.name
        FROM terms t JOIN term_categories c ON c.id = t.category_id
        WHERE t.source IS NULL OR btrim(t.source) = ''
        ORDER BY t.id
        """
    )
    rows = cur.fetchall()
    filled: List[dict] = []
    unmapped: List[dict] = []
    for term_id, term, category in rows:
        source = CATEGORY_SOURCE.get(category)
        if not source:
            unmapped.append({"term": term, "category": category})
            continue
        if apply:
            cur.execute("UPDATE terms SET source = %s, updated_at = now() WHERE id = %s", (source, term_id))
        filled.append({"term": term, "category": category})
    return {
        "candidates": len(rows),
        "filled": len(filled),
        "unmapped_categories": sorted({u["category"] for u in unmapped}),
        "unmapped_terms": unmapped,
        "sample": filled[:10],
    }


def cmd_pinyin(cur, apply: bool) -> dict:
    cur.execute(
        """
        SELECT id, term, pinyin, pinyin_abbr FROM terms
        WHERE pinyin IS NULL OR btrim(pinyin) = ''
        ORDER BY id
        """
    )
    rows = cur.fetchall()
    filled: List[dict] = []
    skipped: List[dict] = []
    for term_id, term, pinyin, abbr in rows:
        full, initials, reason = build_pinyin(term)
        if not full:
            skipped.append({"term": term, "reason": reason})
            continue
        if apply:
            cur.execute(
                "UPDATE terms SET pinyin = %s, pinyin_abbr = %s, updated_at = now() WHERE id = %s",
                (full, initials, term_id),
            )
        filled.append({"term": term, "pinyin": full, "abbr": initials})
    return {
        "candidates": len(rows),
        "filled": len(filled),
        "skipped": len(skipped),
        "skipped_sample": skipped[:30],
        "filled_sample": filled[:15],
    }


def cmd_variants(cur, apply: bool) -> dict:
    cur.execute(
        """
        SELECT term_en, array_agg(id ORDER BY id), array_agg(term ORDER BY id)
        FROM terms
        WHERE term_en IS NOT NULL AND btrim(term_en) <> ''
        GROUP BY term_en HAVING count(*) > 1
        ORDER BY count(*) DESC, term_en
        """
    )
    groups = cur.fetchall()
    created: List[dict] = []
    existing_skipped: List[dict] = []
    for term_en, ids, names in groups:
        canonical_id, canonical_name = ids[0], names[0]
        for term_id, name in zip(ids[1:], names[1:]):
            cur.execute("SELECT id FROM term_variants WHERE variant = %s", (name,))
            if cur.fetchone():
                existing_skipped.append({"variant": name, "canonical": canonical_name, "reason": "变体已存在"})
                continue
            if apply:
                cur.execute(
                    """
                    INSERT INTO term_variants (variant, term_id, similarity, variant_type, created_at, updated_at)
                    VALUES (%s, %s, %s, %s, now(), now())
                    """,
                    (name, canonical_id, 1.0, "synonym"),
                )
            created.append({"variant": name, "canonical": canonical_name, "term_en": term_en})
    return {
        "duplicate_groups": len(groups),
        "variants_created": len(created),
        "skipped": existing_skipped,
        "created": created,
        "groups": [{"term_en": g[0], "names": list(g[2]), "canonical": g[2][0]} for g in groups],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="术语库存量数据富化")
    parser.add_argument("--source", action="store_true", help="分类级溯源回填")
    parser.add_argument("--pinyin", action="store_true", help="拼音/首字母回填")
    parser.add_argument("--variants", action="store_true", help="term_en 重复组生成同义变体")
    parser.add_argument("--apply", action="store_true", help="实际写库（默认干跑）")
    parser.add_argument("--report", default=str(REPORT_PATH))
    args = parser.parse_args()

    if not (args.source or args.pinyin or args.variants):
        parser.error("至少指定 --source / --pinyin / --variants 之一")

    mode = "APPLY" if args.apply else "DRY-RUN"
    print(f"[enrich] 模式={mode}")
    report: Dict[str, object] = {"mode": mode, "generated_at": datetime.now().isoformat(timespec="seconds")}

    conn = psycopg2.connect(**DSN)
    conn.autocommit = False
    cur = conn.cursor()
    try:
        if args.source:
            report["source"] = cmd_source(cur, args.apply)
            print(f"[enrich] 溯源：候选 {report['source']['candidates']} / 回填 {report['source']['filled']}"
                  f" / 未映射分类 {report['source']['unmapped_categories']}")
        if args.pinyin:
            report["pinyin"] = cmd_pinyin(cur, args.apply)
            print(f"[enrich] 拼音：候选 {report['pinyin']['candidates']} / 生成 {report['pinyin']['filled']}"
                  f" / 跳过 {report['pinyin']['skipped']}")
        if args.variants:
            report["variants"] = cmd_variants(cur, args.apply)
            print(f"[enrich] 变体：重复组 {report['variants']['duplicate_groups']}"
                  f" / 新增 {report['variants']['variants_created']}")

        if args.apply:
            conn.commit()
            print("[enrich] 已提交")
        else:
            conn.rollback()
            print("[enrich] 干跑结束，已回滚")

        cur.execute("SELECT count(*) FROM terms WHERE source IS NOT NULL AND btrim(source) <> ''")
        report["db_source_filled_after"] = int(cur.fetchone()[0])
        cur.execute("SELECT count(*) FROM terms WHERE pinyin IS NOT NULL AND btrim(pinyin) <> ''")
        report["db_pinyin_filled_after"] = int(cur.fetchone()[0])
        cur.execute("SELECT count(*) FROM term_variants")
        report["db_variants_after"] = int(cur.fetchone()[0])
        print(f"[enrich] 库内：source {report['db_source_filled_after']} / pinyin {report['db_pinyin_filled_after']}"
              f" / variants {report['db_variants_after']}")

        out = Path(args.report)
        out.parent.mkdir(parents=True, exist_ok=True)
        io.open(out, "w", encoding="utf-8").write(json.dumps(report, ensure_ascii=False, indent=2))
        print(f"[enrich] 报告已写入 {out}")
        return 0
    except Exception as exc:  # noqa: BLE001
        conn.rollback()
        print(f"[enrich] 失败并回滚：{exc}")
        raise
    finally:
        cur.close()
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
