"""推广抽取：扫全部 formula，抽长文本源中文到 UTF-8 JSON（去重）。

用途：全量推广（40 formula）前，先抽取可翻译的源中文到 JSON，供 AI 直译 en/de。
输出 backend/scripts/_src_all.json: { "field_key": 源中文, ... }

field_key 命名：
- {fid}::{fld}                     标量 field（description / processing_method）
- {fid}::mechanism.{k}             方解主体（explanation / constitution / synergy / disclaimer）
- note::{note}                     note 模板（去重后唯一 note 串）

不抽 role（role 走权威 terminology 回填路径，见 backfill_formula_translations_p4.py）。
阈值 MIN_LEN=8：过短 label 不翻译。

用法：
    python scripts/extract_formula_translatable_src.py
"""
import asyncio
import json

import asyncpg

DSN = "postgresql://postgres:password@localhost:5432/rmfood"
SCALAR_FIELDS = ["description", "processing_method"]
MECH_KEYS = ["explanation", "constitution", "synergy", "disclaimer"]
MIN_LEN = 8


async def main():
    db = await asyncpg.connect(DSN)
    rows = await db.fetch(
        "SELECT id, description, processing_method, "
        "ai_recommendations::jsonb mech FROM formulas"
    )
    src = {}
    for r in rows:
        fid = r["id"]
        for fld in SCALAR_FIELDS:
            v = r[fld]
            if isinstance(v, str) and len(v.strip()) >= MIN_LEN:
                src["%d::%s" % (fid, fld)] = v.strip()
        mech = r["mech"]
        if isinstance(mech, str):
            mech = json.loads(mech)
        mech = (mech or {}).get("mechanism") or {}
        for k in MECH_KEYS:
            v = mech.get(k)
            if isinstance(v, str) and len(v.strip()) >= MIN_LEN:
                src["%d::mechanism.%s" % (fid, k)] = v.strip()
        for m in mech.get("mechanisms") or []:
            note = (m or {}).get("note")
            if isinstance(note, str) and len(note.strip()) >= MIN_LEN:
                src["note::" + note.strip()] = note.strip()

    with open("D:/RMFOODFP/backend/scripts/_src_all.json", "w", encoding="utf-8") as f:
        json.dump(src, f, ensure_ascii=False, indent=2)
    fids = set(k.split("::")[0] for k in src if not k.startswith("note::"))
    notes = [k for k in src if k.startswith("note::")]
    narr = [k for k in src if not k.startswith("note::")]
    print("formulas=%d notes_unique=%d narrative=%d total=%d" %
          (len(fids), len(notes), len(narr), len(src)))
    await db.close()


asyncio.run(main())
