# -*- coding: utf-8 -*-
"""修复 food_materials 食源性多肽原料的两处 P0/P1 数据诚实性问题（定向纠错 + 仅填，绝不编造）。

背景：
  food_materials 中「食源性多肽」现代加工食品原料（id 161-175）此前回填尚存两处
  数据诚实性问题：一处残留错误引文（把黑麦论文挂到小麦行），一处证据等级错配
  （临床前-only 行的 indications 为空，前端渲染成「无/无已知用途」，误导用户）。

本脚本两处修复：

FIX 1 — P0-2 残留错误引文：行 168（小麦肽）active_ingredients（定向纠错，仅改该条）。
  现其中一条 = 「ACE 抑制醇溶蛋白衍生肽（LC-MS/MS 定量）[PMID 21985248]」。
  PMID 21985248 已核实 = Hu 2011「LC-MS/MS quantification of bioactive ACE inhibitory
  peptides in RYE malt sourdoughs」（DOI 10.1021/jf2033329）——是**黑麦（rye）**论文，
  而非小麦，故该引文对小麦肽行属**错误归因**。修复：仅将这一条改写为移除错误 PMID 并
  标注引文待补：「ACE 抑制醇溶蛋白衍生肽（体外 LC-MS/MS 定量；引用待补）」。
  行 168 其余 active_ingredients 条目（[0] PMID 37630264）保持不变。
  此为对已记录错误引文的定向纠正，与早前 contraindications 字段的 P0-2 修复口径一致。
  若该条已不含 PMID 21985248，跳过（幂等）。

FIX 2 — P1-8 证据等级错配：10 个「临床前-only」肽行 indications 仅填（only-fill，绝不覆盖）。
  这 10 行（164 乳清肽 / 165 蛋清肽 / 167 大米肽 / 168 小麦肽 / 169 玉米肽 / 170 燕麦肽 /
  171 芝麻肽 / 172 扁豆肽 / 174 螺旋藻肽 / 175 绿豆肽）effects 已填临床终点式动词
  （各自标注 体外/动物/in-silico），但 indications 为空——前端把空 indications 渲染成
  「无」（无已知用途），反而误导。修复：仅当 indications 为 NULL/空时，填入一句**诚实的
  证据边界**陈述（这是声明「缺人体证据」的 absence，与编造恰好相反）。每句按该行 effects
  中**实际出现**的临床前模型类型定制（体外/细胞、动物(如SHR大鼠)、in-silico/分子对接、
  果蝇、线虫 C.elegans 等），并一律以清晰边界收尾。绝不声称任何人体获益——这些句子明确
  否定已确立的人体疗效，这正是要点。若某行 indications 已非空（本不应如此），跳过。

安全机制（与项目规范 / fix_food_peptide_p0_safety.py / fix_food_peptide_p1_wording.py 一致）：
  - 备份先行：写库前把目标行（168 + 上述 10 行）全字段 dump 到 temp/fm_p1b_backup.json。
  - dry-run 默认：不带 --apply 只打印 before/after，不写库。
  - 硬守卫：--apply 必须同时带 --yes-i-know，否则拒绝并 sys.exit(3)。
  - only-fill / 定向 / 幂等：FIX1 仅当该条仍含 PMID 21985248 才改写；FIX2 仅填 NULL。
    重跑 0 更新。
  - updated_at=NOW()；只触碰 168 的 active_ingredients、上述 10 行的 indications，别无其它。
    行 161/162/163/166/173（人体证据行）不在更新集，绝不被触碰。

用法：
  python scripts/fix_food_peptide_p1b_evidence_boundary.py                       # dry-run
  python scripts/fix_food_peptide_p1b_evidence_boundary.py --apply               # 需二次确认
  python scripts/fix_food_peptide_p1b_evidence_boundary.py --apply --yes-i-know  # 确认后写库
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# 备份范围：行 168（FIX1 + FIX2 双涉及）+ 10 个临床前-only 行（FIX2）
BACKUP_IDS = [164, 165, 167, 168, 169, 170, 171, 172, 174, 175]
FIX1_ID = 168  # 小麦肽：active_ingredients 错误引文纠正（也属 FIX2 临床前行）
# 10 个临床前-only 行（ indications 仅填）
PRECLINICAL_IDS = [164, 165, 167, 168, 169, 170, 171, 172, 174, 175]
# 人体证据行：本脚本绝不触碰，验证阶段确认 indications 未变
HUMAN_IDS = [161, 162, 163, 166, 173]

BACKUP_PATH = Path(__file__).resolve().parents[2] / "temp" / "fm_p1b_backup.json"

# FIX 1 — 行 168 active_ingredients 中含 PMID 21985248 的那条（定向纠错）
FIX1_BAD_PMID = "PMID 21985248"
FIX1_NEW_ENTRY = "ACE 抑制醇溶蛋白衍生肽（体外 LC-MS/MS 定量；引用待补）"

# FIX 2 — 每个临床前-only 行的诚实证据边界句（按该行 effects 实际模型类型定制）
# 模板：现有证据仅来自{模型}，提示可能的{活性}，但{无/均无}人体确证功效；不作为人体获益依据。
FIX2_INDICATIONS = {
    164: "现有证据仅来自体外实验与动物研究（ACE抑制为体外；抗氧化、潜在骨保护为动物，后者基于卵巢切除大鼠模型），"
         "提示可能的ACE抑制/抗氧化/骨保护活性，但均无人体确证功效；不作为人体获益依据。",
    165: "现有证据仅来自体外实验与动物研究（ACE抑制为体外；降血压为SHR大鼠；血管舒张为离体大鼠肠系膜动脉NO介导），"
         "提示可能的ACE抑制/降压/血管舒张活性，但均无人体确证功效；不作为人体获益依据。",
    167: "现有证据仅来自体外实验与动物研究（ACE抑制、抗氧化为体外；降压为大鼠在体模型），"
         "提示可能的ACE抑制/抗氧化/降压活性，但均无人体确证功效；不作为人体获益依据。",
    168: "现有证据仅来自体外实验（ACE抑制、抗氧化、抑制α-淀粉酶均为体外），"
         "提示可能的ACE抑制/抗氧化/α-淀粉酶抑制活性，但无人体确证功效；不作为人体获益依据。",
    169: "现有证据仅来自体外实验与动物研究（ACE抑制、抗氧化为体外；降压/抗高血压为SHR大鼠），"
         "提示可能的ACE抑制/抗氧化/降压活性，但均无人体确证功效；不作为人体获益依据。",
    170: "现有证据仅来自体外实验与综述层面的机制候选（抗氧化、抑制胰脂肪酶/α-淀粉酶为体外；ACE抑制/降压为综述机制候选），"
         "提示可能的抗氧化/酶抑制/ACE抑制活性，但无人体确证功效；不作为人体获益依据。",
    171: "现有证据仅来自体外实验与in-silico/分子对接（ACE抑制/潜在辅助降压为体外/in silico/分子对接；抗氧化为体外），"
         "提示可能的ACE抑制/抗氧化活性，但均无人体确证功效；不作为人体获益依据。",
    172: "现有证据仅来自体外实验（抗氧化、ACE抑制/降压、抗糖尿病/抗糖基化、抗增殖均为体外），"
         "提示可能的抗氧化/ACE抑制/抗糖尿病/抗增殖活性，但无人体确证功效；不作为人体获益依据。",
    174: "现有证据仅来自体外实验、细胞与线虫（C.elegans）模型（抗氧化为体外/细胞/线虫），"
         "提示可能的抗氧化活性，但无人体确证功效；不作为人体获益依据。",
    175: "现有证据仅来自体外实验与果蝇模型（抗氧化为体外；抗炎/免疫调节为RAW264.7巨噬细胞体外；改善肠道炎症为果蝇模型），"
         "提示可能的抗氧化/抗炎/免疫调节/改善肠道炎症活性，但均无人体确证功效；不作为人体获益依据。",
}


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def backup(conn):
    """备份目标行（168 + 10 临床前行）全字段到 temp/fm_p1b_backup.json（写库前必做，可逆）。"""
    ids = sorted(set(BACKUP_IDS))
    rows = await conn.fetch(
        "SELECT * FROM food_materials WHERE id = ANY($1) ORDER BY id", ids)
    data = []
    for r in rows:
        d = {}
        for k in r.keys():
            v = r[k]
            if hasattr(v, "isoformat"):
                v = v.isoformat()
            elif isinstance(v, (list, tuple)):
                v = list(v)
            d[k] = v
        data.append(d)
    BACKUP_PATH.parent.mkdir(parents=True, exist_ok=True)
    BACKUP_PATH.write_text(
        json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[BACKUP] 已备份 {len(data)} 行全字段 → {BACKUP_PATH}")
    return len(data)


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="实际写库（默认 dry-run）")
    ap.add_argument("--yes-i-know", action="store_true", help="--apply 二次确认硬守卫")
    args = ap.parse_args()

    if args.apply and not args.yes_i_know:
        print("[REFUSING] --apply 需二次确认：请加 --yes-i-know（先 dry-run 核对）。")
        sys.exit(3)

    conn = await _conn()
    try:
        rows = await conn.fetch(
            "SELECT id, name_cn, active_ingredients, effects, indications "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id",
            sorted(set(BACKUP_IDS) | set(HUMAN_IDS)))
        by_id = {r["id"]: r for r in rows}

        print("=== fix_food_peptide_p1b_evidence_boundary 计划（FIX1 定向纠错 + FIX2 only-fill）===")

        # ---- FIX 1：行 168 active_ingredients 错误引文纠正（定向，仅改含 PMID 21985248 的那条）----
        plan_fix1 = None  # (index, new_list)
        r168 = by_id.get(FIX1_ID)
        if r168 is not None:
            ai = list(r168["active_ingredients"] or [])
            idx = next((i for i, a in enumerate(ai) if FIX1_BAD_PMID in a), None)
            if idx is None:
                print(f"\n  [FIX1] id=168 {r168['name_cn']} → active_ingredients 已不含 "
                      f"{FIX1_BAD_PMID}，跳过（幂等）。")
                for i, a in enumerate(ai):
                    print(f"      现 active_ingredients[{i}]: {a}")
            else:
                new_ai = list(ai)
                print(f"\n  [FIX1] id=168 {r168['name_cn']} → 改写 active_ingredients[{idx}]"
                      f"（移除错误 PMID 21985248 黑麦论文，标注引用待补），其余条目不动:")
                print(f"      before active_ingredients[{idx}]: {new_ai[idx]}")
                new_ai[idx] = FIX1_NEW_ENTRY
                print(f"      after  active_ingredients[{idx}]: {new_ai[idx]}")
                for i, a in enumerate(ai):
                    if i != idx:
                        print(f"      active_ingredients[{i}] 保持不变: {a}")
                plan_fix1 = (idx, new_ai)

        # ---- FIX 2：10 个临床前-only 行 indications 仅填 ----
        plan_fix2 = {}  # id -> sentence
        print("\n  --- FIX 2：临床前-only 行 indications 仅填（诚实证据边界）---")
        for pid in PRECLINICAL_IDS:
            r = by_id.get(pid)
            if r is None:
                print(f"\n  [FIX2] id={pid} → 未找到，跳过。")
                continue
            sent = FIX2_INDICATIONS[pid]
            if r["indications"] is not None and str(r["indications"]).strip() != "":
                print(f"\n  [FIX2] id={pid} {r['name_cn']} → indications 已非空，跳过（only-fill）: "
                      f"{r['indications']}")
            else:
                print(f"\n  [FIX2] id={pid} {r['name_cn']} → 填 indications（现=NULL/空）:")
                print(f"      模型依据(effects): {[e for e in (r['effects'] or [])]}")
                print(f"      after indications: {sent}")
                plan_fix2[pid] = sent

        if not args.apply:
            n1 = 1 if plan_fix1 is not None else 0
            n2 = len(plan_fix2)
            print(f"\n[dry-run] 未写库。将 FIX1 定向纠错 {n1} 行（id=168 active_ingredients）、"
                  f"FIX2 仅填 {n2} 行（indications）。"
                  "确认后执行：python scripts/fix_food_peptide_p1b_evidence_boundary.py --apply --yes-i-know")
            return

        # 写库前备份
        await backup(conn)

        updated = 0

        # FIX 1 — 定向纠错（行内 re-check 保证幂等）
        if plan_fix1 is not None:
            idx, new_ai = plan_fix1
            cur = await conn.fetchrow(
                "SELECT active_ingredients FROM food_materials WHERE id=$1", FIX1_ID)
            cur_ai = list(cur["active_ingredients"] or [])
            if idx < len(cur_ai) and FIX1_BAD_PMID in cur_ai[idx]:
                await conn.execute(
                    "UPDATE food_materials SET active_ingredients=$1, updated_at=NOW() WHERE id=$2",
                    new_ai, FIX1_ID)
                print(f"[APPLY] FIX1 实际纠正 id=168 小麦肽 active_ingredients[{idx}]"
                      f"（移除错误 PMID 21985248，标注引用待补），其余条目未动。")
                updated += 1
            else:
                print("[APPLY] FIX1 幂等跳过（该条已非错误引文）。")

        # FIX 2 — only-fill（行内 re-check 保证幂等）
        for pid, sent in plan_fix2.items():
            cur = await conn.fetchrow(
                "SELECT indications FROM food_materials WHERE id=$1", pid)
            if cur["indications"] is None or str(cur["indications"]).strip() == "":
                await conn.execute(
                    "UPDATE food_materials SET indications=$1, updated_at=NOW() WHERE id=$2",
                    sent, pid)
                print(f"[APPLY] FIX2 实际仅填 id={pid} {by_id[pid]['name_cn']} indications"
                      f"（诚实证据边界），effects/active_ingredients 未动。")
                updated += 1
            else:
                print(f"[APPLY] FIX2 幂等跳过 id={pid}（indications 已非空）: {cur['indications']}")

        # 验证：行 168 active_ingredients + 10 行 indications + 5 人体行未变
        print("\n=== VERIFY 行 168 active_ingredients + 10 临床前行 indications ===")
        vrows = await conn.fetch(
            "SELECT id, name_cn, active_ingredients, effects, indications, updated_at "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", sorted(set(BACKUP_IDS)))
        for r in vrows:
            print(f"  id={r['id']} {r['name_cn']} | updated_at={r['updated_at']}")
            if r["id"] == FIX1_ID:
                ai = r["active_ingredients"] or []
                for i, a in enumerate(ai):
                    print(f"      active_ingredients[{i}]: {a}")
                ok1 = all(FIX1_BAD_PMID not in a for a in ai)
                ok2 = FIX1_NEW_ENTRY in ai
                # 其余条目（PMID 37630264）应仍在
                ok3 = any("PMID 37630264" in a for a in ai)
                print(f"      CHECK: 无 PMID 21985248={ok1}；含新待补条={ok2}；"
                      f"原 PMID 37630264 条保留={ok3}")
            if r["indications"] is not None:
                print(f"      indications: {r['indications']}")
                ok = ("无人体确证功效" in r["indications"]) or ("但无人体确证功效" in r["indications"])
                print(f"      CHECK: 含诚实边界「无人体确证功效」={ok}")

        print("\n=== VERIFY 5 人体证据行（161/162/163/166/173）indications 未被触碰 ===")
        hrows = await conn.fetch(
            "SELECT id, name_cn, indications, updated_at "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", HUMAN_IDS)
        for r in hrows:
            nonempty = r["indications"] is not None and str(r["indications"]).strip() != ""
            print(f"  id={r['id']} {r['name_cn']} | indications 非空={nonempty} | "
                  f"updated_at={r['updated_at']} | indications: {r['indications']}")

        print(f"\n[VERIFY] 本次共更新 {updated} 行（期望=11：1×FIX1 + 10×FIX2）。"
              "只触碰 168.active_ingredients 与 10 临床前行的 indications，"
              "未改任何其它行/字段；5 个人体证据行（161/162/163/166/173）未被触碰。")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
