# -*- coding: utf-8 -*-
"""修复 food_materials 食源性多肽原料的两处 P1 数据措辞/一致性问题（定向纠错 + 仅填，绝不编造）。

背景：
  food_materials 中「食源性多肽」现代加工食品原料（id 161-175）此前回填存在两处
  措辞/一致性问题：一处功效措辞过度概括（把单项 RCT 说成类效应），一处法规字段自相矛盾
  （列了已批准地区却无法规状态）。

本脚本两处修复：

FIX 1 — P1-7：行 173（牛骨胶原蛋白肽）功效措辞过度概括（定向纠错，仅改第一条）。
  现 effects[0] = 「膝关节骨关节炎疼痛/功能改善（人体RCT，牛源胶原肽）」。
  该膝 OA 证据是单一厂商特定产品（Wellnex Type J）的**单项五臂 RCT**（PMID 38235711），
  而非全品类共识。现措辞易被读成「牛源胶原肽类普遍有效」。修复：仅将 effects[0] 收紧为
  「膝关节骨关节炎疼痛/功能改善（单项五臂人体RCT·特定牛源胶原肽产品·需重复验证）」。
  effects[1]（皮肤弹性/保湿）保持不变；indications 保持不变（其已写「属辅助调理」）。
  此为对已过度陈述主张的措辞收紧，非编造。若 effects[0] 已是收紧后形式，跳过（幂等）。

FIX 2 — P1-9：行 169（玉米肽）法规状态自相矛盾（only-fill）。
  现状 approved_regions 已列 3 个地区（中国/美国/欧盟），但 regulatory_status = NULL——
  一边声称已批准地区，一边不写法规状态，自相矛盾。修复：仅填 regulatory_status 为
  「常规食品原料（基于来源食物推断，非肽原料专属合规认定）」——诚实反映「玉米作为来源食物
  属常规」而**不**声称肽原料专属 GRAS/新食品认定。与同级行（163/167/168/170/172/175 均写
  「常规食品原料…」）口径一致。approved_regions 保持不变（玉米在这些地区确属常规食品）。
  绝不编造任何 GRAS/新食品编号。若 regulatory_status 已非 NULL，跳过（幂等）。

安全机制（与项目规范 / fix_food_peptide_p0_safety.py 一致）：
  - 备份先行：写库前把目标行（169/173）全字段 dump 到 temp/fm_p1_wording_backup.json。
  - dry-run 默认：不带 --apply 只打印 before/after，不写库。
  - 硬守卫：--apply 必须同时带 --yes-i-know，否则拒绝并 sys.exit(3)。
  - only-fill / 定向 / 幂等：FIX1 仅当 effects[0] 仍为旧措辞才改写；FIX2 仅填 NULL。
    重跑 0 更新。
  - updated_at=NOW()；只触碰 173 的 effects、169 的 regulatory_status，别无其它。

⚠ 已知局限（仅打印，不改动）：行 169 approved_regions 声称「美国（常规食品原料）/
   欧盟（常规食品原料）」——对一种常规食品成分而言这是**推断**（基于玉米/玉米蛋白的
   普通食品地位），并非已核实的监管批准。本脚本按规范不改 approved_regions，仅在此
   记录该局限供人工知悉。

用法：
  python scripts/fix_food_peptide_p1_wording.py                       # dry-run
  python scripts/fix_food_peptide_p1_wording.py --apply               # 需二次确认
  python scripts/fix_food_peptide_p1_wording.py --apply --yes-i-know  # 确认后写库
"""
import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

BACKUP_IDS = [169, 173]  # 备份范围：本次涉及的两行
FIX1_ID = 173            # 牛骨胶原蛋白肽：功效措辞收紧
FIX2_ID = 169            # 玉米肽：法规状态仅填

BACKUP_PATH = Path(__file__).resolve().parents[2] / "temp" / "fm_p1_wording_backup.json"

# FIX 1 — 行 173 effects[0] 收紧（旧→新），effects[1] 不动
FIX1_OLD_EFFECT0 = "膝关节骨关节炎疼痛/功能改善（人体RCT，牛源胶原肽）"
FIX1_NEW_EFFECT0 = "膝关节骨关节炎疼痛/功能改善（单项五臂人体RCT·特定牛源胶原肽产品·需重复验证）"

# FIX 2 — 行 169 仅填 regulatory_status（现 NULL）
FIX2_REG_STATUS = "常规食品原料（基于来源食物推断，非肽原料专属合规认定）"


async def _conn():
    import asyncpg
    url = ""
    for line in (Path(__file__).resolve().parents[1] / ".env").read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line.startswith("DATABASE_URL="):
            url = line.split("=", 1)[1].strip().strip('"').strip("'")
    return await asyncpg.connect(url.replace("postgresql+asyncpg://", "postgresql://"))


async def backup(conn):
    """备份目标 2 行（169/173）全字段到 temp/fm_p1_wording_backup.json（写库前必做，可逆）。"""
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
        rows = await conn.fetch(
            "SELECT id, name_cn, effects, indications, regulatory_status, approved_regions "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", BACKUP_IDS)
        by_id = {r["id"]: r for r in rows}

        print("=== fix_food_peptide_p1_wording 计划（FIX1 定向纠错 + FIX2 only-fill）===")

        # ---- FIX 1：行 173 effects[0] 收紧 ----
        plan_fix1 = None
        r173 = by_id.get(FIX1_ID)
        if r173 is not None:
            eff = list(r173["effects"] or [])
            if len(eff) == 0:
                print(f"\n  [FIX1] id=173 {r173['name_cn']} → effects 为空，无第一条可收紧，跳过。")
            elif eff[0] == FIX1_NEW_EFFECT0:
                print(f"\n  [FIX1] id=173 {r173['name_cn']} → 已是收紧后措辞，跳过（幂等）。")
                print(f"      现 effects[0]: {eff[0]}")
            elif eff[0] == FIX1_OLD_EFFECT0:
                new_eff = list(eff)
                print(f"\n  [FIX1] id=173 {r173['name_cn']} → 收紧 effects[0]（膝OA 措辞），其余不动:")
                print(f"      before effects[0]: {new_eff[0]}")
                new_eff[0] = FIX1_NEW_EFFECT0
                print(f"      after  effects[0]: {new_eff[0]}")
                print(f"      effects[1] 保持不变: {eff[1] if len(eff) > 1 else '(无)'}")
                print(f"      完整 after effects={new_eff}")
                print(f"      indications 保持不变（已含「属辅助调理」）: {r173['indications']}")
                plan_fix1 = new_eff
            else:
                print(f"\n  [FIX1] id=173 {r173['name_cn']} → effects[0] 非预期旧措辞，谨慎跳过（幂等）。")
                print(f"      现 effects[0]: {eff[0]}")

        # ---- FIX 2：行 169 仅填 regulatory_status ----
        plan_fix2 = None
        r169 = by_id.get(FIX2_ID)
        if r169 is not None:
            if r169["regulatory_status"] is not None:
                print(f"\n  [FIX2] id=169 {r169['name_cn']} → regulatory_status 已非 NULL，跳过（only-fill）: "
                      f"{r169['regulatory_status']}")
            else:
                print(f"\n  [FIX2] id=169 {r169['name_cn']} → 填 regulatory_status（现=NULL）:")
                print(f"      after: {FIX2_REG_STATUS}")
                print(f"      approved_regions 保持不变: {r169['approved_regions']}")
                plan_fix2 = FIX2_REG_STATUS
                # 已知局限：仅打印，不改 approved_regions
                print("      [LIMITATION] approved_regions 声称「美国/欧盟（常规食品原料）」对常规食品成分属"
                      "推断（基于玉米普通食品地位），非已核实监管批准；本脚本不改，仅记录供人工知悉。")

        if not args.apply:
            n1 = 1 if plan_fix1 is not None else 0
            n2 = 1 if plan_fix2 is not None else 0
            print(f"\n[dry-run] 未写库。将 FIX1 收紧 {n1} 行（id=173 effects）、"
                  f"FIX2 仅填 {n2} 行（id=169 regulatory_status）。"
                  "确认后执行：python scripts/fix_food_peptide_p1_wording.py --apply --yes-i-know")
            return

        # 写库前备份
        await backup(conn)

        updated = 0

        # FIX 1 — 定向纠错（行内 re-check 保证幂等）
        if plan_fix1 is not None:
            cur = await conn.fetchrow(
                "SELECT effects FROM food_materials WHERE id=$1", FIX1_ID)
            cur_eff = list(cur["effects"] or [])
            if cur_eff and cur_eff[0] == FIX1_OLD_EFFECT0:
                await conn.execute(
                    "UPDATE food_materials SET effects=$1, updated_at=NOW() WHERE id=$2",
                    plan_fix1, FIX1_ID)
                print("[APPLY] FIX1 实际收紧 id=173 牛骨胶原蛋白肽 effects[0]（膝OA 单项RCT措辞），"
                      "effects[1] 与 indications 未动。")
                updated += 1
            else:
                print(f"[APPLY] FIX1 幂等跳过（effects[0] 已非旧措辞）: {cur_eff[0] if cur_eff else '(空)'}")

        # FIX 2 — only-fill（行内 re-check 保证幂等）
        if plan_fix2 is not None:
            cur = await conn.fetchrow(
                "SELECT regulatory_status FROM food_materials WHERE id=$1", FIX2_ID)
            if cur["regulatory_status"] is None:
                await conn.execute(
                    "UPDATE food_materials SET regulatory_status=$1, updated_at=NOW() WHERE id=$2",
                    plan_fix2, FIX2_ID)
                print("[APPLY] FIX2 实际仅填 id=169 玉米肽 regulatory_status，approved_regions 未动。")
                updated += 1
            else:
                print(f"[APPLY] FIX2 幂等跳过（regulatory_status 已非 NULL）: {cur['regulatory_status']}")

        # 验证：打印两行最终受影响字段
        print("\n=== VERIFY 最终（169 / 173）===")
        vrows = await conn.fetch(
            "SELECT id, name_cn, effects, indications, regulatory_status, approved_regions, updated_at "
            "FROM food_materials WHERE id = ANY($1) ORDER BY id", BACKUP_IDS)
        for r in vrows:
            print(f"  id={r['id']} {r['name_cn']} | updated_at={r['updated_at']}")
            if r["id"] == 173:
                eff = r["effects"] or []
                print(f"      effects[0]（应已收紧）: {eff[0] if eff else '(空)'}")
                print(f"      effects[1]（应未变）  : {eff[1] if len(eff) > 1 else '(无)'}")
                print(f"      indications（应未变，含「属辅助调理」）: {r['indications']}")
                ok1 = bool(eff) and eff[0] == FIX1_NEW_EFFECT0
                ok2 = len(eff) > 1 and eff[1] == "皮肤弹性/保湿改善（胶原水解物类效应）"
                ok3 = r["indications"] is not None and "属辅助调理" in r["indications"]
                print(f"      CHECK: effects[0]收紧={ok1}；effects[1]未变={ok2}；indications未变={ok3}")
            if r["id"] == 169:
                print(f"      regulatory_status（应已填）: {r['regulatory_status']}")
                print(f"      approved_regions（应未变）  : {r['approved_regions']}")
                ok1 = r["regulatory_status"] == FIX2_REG_STATUS
                ok2 = r["approved_regions"] == ["中国（玉米为普通食品）", "美国（常规食品原料）", "欧盟（常规食品原料）"]
                print(f"      CHECK: regulatory_status已填={ok1}；approved_regions未变={ok2}")

        print(f"\n[VERIFY] 本次共更新 {updated} 行（期望=2）。"
              "只触碰 173.effects 与 169.regulatory_status，未改任何其它行/字段。")
        print("[LIMITATION] 行 169 approved_regions「美国/欧盟」对常规食品成分属推断（非已核实监管批准），"
              "按规范保留原值，供人工知悉。")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
