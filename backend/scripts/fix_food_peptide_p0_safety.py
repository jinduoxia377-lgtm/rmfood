# -*- coding: utf-8 -*-
"""修复 food_materials 食源性多肽原料的两处 P0 安全数据问题（仅填 + 定向纠错，绝不编造）。

背景：
  food_materials 中 15 行「食源性多肽」现代加工食品原料（id 161-175，
  source_db=pubmed_literature_expert_review）此前回填时，6 行公认主要食物过敏原的
  contraindications 被诚实留空（当时未获可引用专门文献），另有 1 行（小麦肽 168）
  的乳糜泻禁忌条目挂了一个错误的 PMID。

本脚本两处修复：

FIX 1 — P0-1：6 行公认主要过敏原缺 contraindications（only-fill）。
  行 162(胶原蛋白肽) / 164(乳清肽) / 165(蛋清肽) / 166(酪蛋白肽) /
      171(芝麻肽) / 173(牛骨胶原蛋白肽)。
  现状 contraindications 为 NULL。同级豆/谷行（161 大豆 / 163 豌豆 / 169 玉米 /
  170 燕麦 / 172 扁豆 / 175 绿豆）早已填了「对源蛋白过敏」类禁忌，口径一致。
  这 6 种是公认主要食物过敏原（FAO/WHO 八大类及美国 FASTER Act 2023 法定），补
  「对源蛋白过敏」警示属事实性公共知识，与豆/谷行同一标准，非编造。
  仅填 contraindications 为空/NULL 的行；非空一律跳过（only-fill / 幂等）。

FIX 2 — P0-2：小麦肽 168 乳糜泻禁忌条目错误引用（定向纠错，仅改该条目）。
  现有条目「乳糜泻/麸质相关疾病——小麦源肽保留麸质(麦醇溶蛋白)序列 [PMID 21985248]」
  中 PMID 21985248 经核实为 Hu 2011「LC-MS/MS quantification of bioactive ACE
  inhibitory peptides in rye malt sourdoughs」(J Agric Food Chem,
  DOI 10.1021/jf2033329)——一篇黑麦酸面团 ACE 肽定量论文，与乳糜泻/麸质/小麦无关，
  属错误引用。修复：仅将该条目改写为去掉错误 PMID、标注「引用待补」的公认机制描述，
  保留另一条「小麦过敏…」条目不变。此为对已记录错误的定向纠正，非编造。
  ⚠ 额外 WARNING（不改动）：同 PMID 21985248 亦被 168 的 active_ingredients 条目
  「ACE 抑制醇溶蛋白衍生肽（LC-MS/MS 定量）[PMID 21985248]」引用，而该论文研究的是
  黑麦，此处引用同样存疑 → 仅打印告警供人工复核，绝不修改 active_ingredients。

安全机制（与项目规范一致）：
  - 备份先行：写库前把目标行全字段 dump 到 temp/fm_p0_backup.json（UTF-8 可读 JSON）。
  - dry-run 默认：不带 --apply 只打印计划，不写库。
  - 硬守卫：--apply 必须同时带 --yes-i-know，否则拒绝并 sys.exit(3)。
  - only-fill / 幂等：FIX1 仅填空行；FIX2 仅当目标错误条目仍存在才改写。重跑 0 更新。
  - updated_at=NOW()；source_db 统一 pubmed_literature_expert_review；
    data_quality 保留原值（仅当为 NULL 时填）。

用法：
  python scripts/fix_food_peptide_p0_safety.py                       # dry-run
  python scripts/fix_food_peptide_p0_safety.py --apply               # 需二次确认
  python scripts/fix_food_peptide_p0_safety.py --apply --yes-i-know  # 确认后写库
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

SOURCE_DB = "pubmed_literature_expert_review"  # ≤50 字符

BACKUP_PATH = Path(__file__).resolve().parents[2] / "temp" / "fm_p0_backup.json"

BACKUP_IDS = list(range(161, 176))   # 备份范围：全部 15 行食源肽
FIX1_IDS = [162, 164, 165, 166, 171, 173]  # 6 行公认过敏原缺禁忌

# FIX 1 — 事实性公共知识过敏原警示（与豆/谷行同标准，非编造）
ALLERGEN_CONTRA = {
    162: ["牛/鱼源蛋白过敏（胶原蛋白肽源自动物胶原，对相应来源蛋白过敏者慎用）"],
    164: ["牛奶过敏（牛奶为公认主要食物过敏原）"],
    165: ["鸡蛋过敏（鸡蛋为公认主要食物过敏原）"],
    166: ["牛奶过敏（牛奶为公认主要食物过敏原）"],
    171: ["芝麻过敏（芝麻为公认主要食物过敏原；美国 FASTER Act 2023 列为第9大法定过敏原）"],
    173: ["牛源蛋白过敏（牛骨胶原肽源自牛胶原，对牛源蛋白过敏者慎用）"],
}

# FIX 2 — 小麦肽 168 乳糜泻条目纠错
WRONG_CELIAC_OLD = "乳糜泻/麸质相关疾病——小麦源肽保留麸质(麦醇溶蛋白)序列 [PMID 21985248]"
CELIAAC_NEW = "乳糜泻/麸质相关疾病——小麦源肽可能保留麦醇溶蛋白(麸质)序列（公认机制，引用待补）"
MISCITED_PMID = "21985248"


def _is_empty_array(v):
    return v is None or len(v) == 0


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def backup(conn):
    """备份目标 15 行全字段到 temp/fm_p0_backup.json（写库前必做，可逆）。"""
    rows = await conn.fetch(
        "SELECT * FROM food_materials WHERE id = ANY($1) ORDER BY id", BACKUP_IDS)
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
        ids = sorted(set(FIX1_IDS + [168]))
        rows = await conn.fetch(
            "SELECT id, name_cn, contraindications, active_ingredients, "
            "source_db, data_quality "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", ids)

        before_counts = {
            "fix1_empty_contra": sum(1 for r in rows
                                     if r["id"] in FIX1_IDS and _is_empty_array(r["contraindications"])),
            "fix1_already_filled": sum(1 for r in rows
                                       if r["id"] in FIX1_IDS and not _is_empty_array(r["contraindications"])),
        }

        print("=== fix_food_peptide_p0_safety 计划（FIX1 only-fill + FIX2 定向纠错）===")
        print(f"[before] 目标行={len(rows)}；FIX1 空禁忌待填={before_counts['fix1_empty_contra']}，"
              f"FIX1 已非空将跳过={before_counts['fix1_already_filled']}")

        plan_fix1 = []
        for r in rows:
            fid = r["id"]
            if fid not in FIX1_IDS:
                continue
            if _is_empty_array(r["contraindications"]):
                plan_fix1.append((fid, r["name_cn"], ALLERGEN_CONTRA[fid]))
                print(f"\n  [FIX1] id={fid} {r['name_cn']} → 填 contraindications（现=空）:")
                print(f"      after: {ALLERGEN_CONTRA[fid]}")
            else:
                print(f"\n  [FIX1] id={fid} {r['name_cn']} → 跳过（已非空，only-fill）: "
                      f"{r['contraindications']}")

        # FIX 2 — 定位 168 中含错误 PMID 的乳糜泻条目
        plan_fix2 = None
        for r in rows:
            if r["id"] != 168:
                continue
            contra = list(r["contraindications"] or [])
            wrong_idx = [i for i, e in enumerate(contra) if MISCITED_PMID in (e or "")]
            if not wrong_idx:
                print(f"\n  [FIX2] id=168 小麦肽 → 无含 PMID {MISCITED_PMID} 的乳糜泻条目，"
                      f"无需纠错（幂等跳过）。现禁忌={contra}")
                break
            new_contra = list(contra)
            for i in wrong_idx:
                print(f"\n  [FIX2] id=168 小麦肽 → 改写禁忌条目 #{i}（去错误 PMID，保留其余）:")
                print(f"      before: {new_contra[i]}")
                new_contra[i] = CELIAAC_NEW
                print(f"      after:  {new_contra[i]}")
            print(f"      完整 after 禁忌={new_contra}")
            plan_fix2 = new_contra
            # WARNING：同 PMID 亦被 active_ingredients 引用（黑麦论文），仅告警不改
            for ai in (r["active_ingredients"] or []):
                if MISCITED_PMID in (ai or ""):
                    print(f"  [WARNING] id=168 active_ingredients 条目「{ai}」亦引用 PMID "
                          f"{MISCITED_PMID}（该论文为黑麦酸面团 ACE 肽研究），此处引用存疑，"
                          f"请人工复核。本脚本按规范不修改 active_ingredients。")
            break

        if not args.apply:
            print(f"\n[dry-run] 未写库。将 FIX1 填 {len(plan_fix1)} 行、"
                  f"FIX2 {'纠错 1 行' if plan_fix2 is not None else '跳过'}。"
                  "确认后执行：python scripts/fix_food_peptide_p0_safety.py --apply --yes-i-know")
            return

        # 写库前备份
        await backup(conn)

        updated = 0
        # FIX 1 — only-fill（行内 re-check 保证幂等）
        for fid, name, val in plan_fix1:
            cur = await conn.fetchrow(
                "SELECT contraindications, data_quality FROM food_materials WHERE id=$1", fid)
            if not _is_empty_array(cur["contraindications"]):
                continue  # only-fill
            sets = ["contraindications=$1", "source_db=$2", "updated_at=NOW()"]
            vals = [val, SOURCE_DB]
            n = 3
            if cur["data_quality"] is None:  # data_quality 保留原值，仅 NULL 时填
                sets.append(f"data_quality=${n}")
                vals.append(0.80)
                n += 1
            await conn.execute(
                f"UPDATE food_materials SET {', '.join(sets)} WHERE id=${n}", *vals, fid)
            updated += 1
        print(f"\n[APPLY] FIX1 实际填 {updated} 行公认过敏原 contraindications。")

        # FIX 2 — 定向纠错（仅当错误条目仍在才改）
        if plan_fix2 is not None:
            cur = await conn.fetchrow(
                "SELECT contraindications, data_quality FROM food_materials WHERE id=168")
            still = any(MISCITED_PMID in (e or "") for e in (cur["contraindications"] or []))
            if still:
                sets = ["contraindications=$1", "updated_at=NOW()"]
                vals = [plan_fix2]
                n = 2
                if cur["data_quality"] is None:
                    sets.append(f"data_quality=${n}")
                    vals.append(0.80)
                    n += 1
                await conn.execute(
                    f"UPDATE food_materials SET {', '.join(sets)} WHERE id=${n}", *vals, 168)
                print("[APPLY] FIX2 实际纠错 id=168 小麦肽乳糜泻禁忌条目（去错误 PMID，小麦过敏条目保留）。")
                updated += 1
            else:
                print("[APPLY] FIX2 幂等跳过（错误 PMID 条目已不存在）。")

        # 验证：打印 7 行最终 contraindications
        print("\n=== VERIFY 最终 contraindications（162/164/165/166/168/171/173）===")
        vrows = await conn.fetch(
            "SELECT id, name_cn, contraindications, source_db, data_quality "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id",
            [162, 164, 165, 166, 168, 171, 173])
        for r in vrows:
            print(f"  id={r['id']} {r['name_cn']} | src={r['source_db']} dq={r['data_quality']}")
            for e in (r["contraindications"] or []):
                print(f"      - {e}")
            if not r["contraindications"]:
                print("      (空)")

        after_fix1_filled = sum(1 for r in vrows
                                if r["id"] in FIX1_IDS and not _is_empty_array(r["contraindications"]))
        print(f"\n[VERIFY] FIX1 目标 6 行现已填禁忌={after_fix1_filled}/6；"
              f"168 含错误 PMID 条目={any(MISCITED_PMID in (e or '') for e in (vrows[3]['contraindications'] or []) if vrows[3]['id']==168)}")
        print(f"[APPLY] 本次共更新 {updated} 行；source_db={SOURCE_DB}，updated_at=NOW()。"
              "未触碰任何其它字段（active_ingredients/effects/indications/剂量/法规/药代均未改）。")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
