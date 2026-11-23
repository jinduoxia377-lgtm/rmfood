"""第九批：把 bioactive_peptides.peptide_type_code 从 89.35%(7551) 推到 100%(8451)。

诚实语义桶扩词表 + 逐行确定性分类（依据 design_type_100pct.md，覆盖实测 100+44+6+125+625=900）。

桶设计（绝不把无证据/非食源行塞进食源类型码）：
  SYNTHETIC          合成/人工肽            source_protein 字面即合成/人工构建
  NON-FOOD-PROTEIN   非食源蛋白            Fibrinogen/Histone/Laminin/Elastin/Fibronectin/Keratin/Defensin 等
  NON-FOOD-SPECIES   非食源物种肽          organism 为非食用物种/病毒（含 Fibrinogen-HIV 的病毒行）
  FOOD-UNRESOLVED    食源物种(蛋白型未定)   organism 为食源物种但仅物种/组织泛称、缺蛋白型证据
  UNRESOLVED         来源不可判定          两来源列+food_material_id+origin_kingdom 全 NULL（诚实标注不可判定）

非破坏/幂等/可回滚：
  - 词表 INSERT ... ON CONFLICT(code) DO NOTHING（幂等；只增 5 新码，绝不改 22 食源码）。
  - 只 UPDATE **peptide_type_code 一列**，WHERE **恒带 peptide_type_code IS NULL**：已填 7551 行物理不可达。
  - 刻意不写 updated_at（沿用既有回填口径）。
  - --apply 前把将改动行(id+old NULL+new code+证据字段)备份到 backfill_type_100pct_backup.json。
  - --rollback：先按 5 新码把引用它们的行置回 NULL，再删词表 5 行（精确还原）。
  - FK 预检：写入 code 必须 ⊆ 词表 code（全局唯一）。
用法：dry-run(默认) / --apply --yes-i-know / --rollback --yes-i-know
"""
import argparse
import asyncio
import datetime
import json
import sys

import asyncpg

DB = 'postgresql://postgres:password@localhost:5432/rmfood'

# ── 5 个诚实语义桶新码（dimension='peptide_type'，source='curated'）──────────────
NEW_CODES = [
    {
        'code': 'SYNTHETIC', 'name_cn': '合成/人工肽',
        'name_en': 'Synthetic / Artificial peptide', 'parent_code': 'SYNTHETIC',
        'sort_order': 900,
        'definition': ('source_organism 或 source_protein 明确标注为 Artificial / Synthetic / Modified / '
                       '人工构建 / 细胞穿透合成序列的肽；非自然界食源蛋白来源。'),
        'examples': 'Synthetic analog、Synthetic、Artificial construct、Modified peptide、Penetratin、Diatos、Transportan',
    },
    {
        'code': 'NON-FOOD-PROTEIN', 'name_cn': '非食源蛋白',
        'name_en': 'Non-food protein', 'parent_code': 'NON-FOOD',
        'sort_order': 901,
        'definition': ('来源于非食用组织/非食源蛋白的肽（人体/牛的结构蛋白、血液蛋白、组蛋白、角蛋白、防御素等），'
                       '不属药食同源食材蛋白。无论 organism 是人、牛、鸡、羊、猪。'),
        'examples': ('Fibrinogen、Histone H2A/H4、Laminin、Fibronectin、Elastin、Keratin、'
                     'Keratin-derived peptide、Defensin-like peptide、Tat'),
    },
    {
        'code': 'NON-FOOD-SPECIES', 'name_cn': '非食源物种肽',
        'name_en': 'Non-food-species peptide', 'parent_code': 'NON-FOOD',
        'sort_order': 902,
        'definition': '来源于明确非食用物种（病毒、昆虫、蛛形、环节、鳞翅等）的肽。',
        'examples': 'HIV Tat(病毒)、Antennapedia(果蝇)、Maurocalcine(蝎)、Cecropin precursor(天蚕蛾)、Silk fibroin(家蚕)、Hirudin(水蛭)',
    },
    {
        'code': 'FOOD-UNRESOLVED', 'name_cn': '食源物种(蛋白型未定)',
        'name_en': 'Food species, protein type unresolved', 'parent_code': 'FOOD-UNRESOLVED',
        'sort_order': 903,
        'definition': ('source_organism/source_protein 已证为食用物种或食用组织，但行内未指明具体蛋白型'
                       '（未区分肌原纤维/胶原/卵白…），无法诚实归入任一具体食源码；只标「食源但类型未定」，不猜具体食源码。'),
        'examples': 'Salmon、Alaska pollock、Tuna、Chum salmon、Sardinelle、Turkey、Chicken egg、Sea cucumber、Jellyfish、Scale protein、Fish scale、Fish skin、Bovine brain',
    },
    {
        'code': 'UNRESOLVED', 'name_cn': '来源不可判定',
        'name_en': 'Unresolved provenance', 'parent_code': 'UNRESOLVED',
        'sort_order': 904,
        'definition': ('source_protein 与 source_organism 均为 NULL、无任何来源证据（food_material_id NULL、'
                       'origin_kingdom NULL），无法判定食源与否，更无法判定蛋白型；如实标注「数据库目前无法判定」，非编造。'),
        'examples': 'PubMed 单序列肽 + 无任何来源的 synthetic_unverified 序列',
    },
]
NEW_CODE_LIST = [x['code'] for x in NEW_CODES]

# ── 逐行确定性分类 ─────────────────────────────────────────────────────────────
# 非食源蛋白（无论 organism 是人/牛/鸡/羊/猪）——明确非食源蛋白名
NONFOOD_PROTEIN = {
    'Fibrinogen', 'Histone H2A', 'Histone H4', 'Laminin', 'Fibronectin',
    'Elastin', 'Keratin', 'Keratin-derived peptide', 'Defensin-like peptide', 'Tat',
}
# 非食源物种/病毒专属（这些 source_protein 的 organism 必为非食用物种/病毒）
NONFOOD_SPECIES_PROTEIN = {
    'HIV Tat', 'Antennapedia', 'Maurocalcine', 'Cecropin precursor',
    'Silk fibroin', 'Hirudin',
}
# 合成/人工构建（source_protein 字面即合成/人工）
SYNTH_PROTEIN = {
    'Synthetic analog', 'Synthetic', 'Artificial construct', 'Modified peptide',
    'Penetratin', 'Diatos', 'Transportan',
}
# 非食源物种 organism 兜底（若 source_protein 未列但 organism 明确非食用）
NONFOOD_ORGANISM = {
    'Homo sapiens', 'Drosophila melanogaster', 'Bombyx mori', 'Hyalophora cecropia',
    'Scorpio maurus', 'Human immunodeficiency virus', 'Hirudo medicinalis',
}
SYNTH_ORGANISM = {'Artificial', 'Synthetic'}


def classify(sp, org):
    """按 design_type_100pct.md §2 逐行确定性分类。sp=source_protein, org=source_organism。"""
    if sp is None and org is None:
        return 'UNRESOLVED'                      # 完全无来源证据
    if sp in NONFOOD_SPECIES_PROTEIN:
        return 'NON-FOOD-SPECIES'                # 病毒/昆虫/蛛形/环节/鳞翅专属肽
    if sp in NONFOOD_PROTEIN:
        return 'NON-FOOD-PROTEIN'                # ECM/血液/核/角蛋白/防御素（人不分物种）
    if sp in SYNTH_PROTEIN:
        return 'SYNTHETIC'                       # 合成/人工构建
    if org in SYNTH_ORGANISM:
        return 'SYNTHETIC'                       # organism=Artificial/Synthetic
    if org in NONFOOD_ORGANISM:
        return 'NON-FOOD-SPECIES'                # organism 明确非食用物种兜底
    return 'FOOD-UNRESOLVED'                     # 食源物种/组织泛称、缺蛋白型证据


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('--rollback', action='store_true')
    ap.add_argument('--yes-i-know', action='store_true')
    a = ap.parse_args()

    c = await asyncpg.connect(DB)

    if a.rollback:
        if not a.yes_i_know:
            print('[REFUSING] --rollback 需 --yes-i-know')
            await c.close()
            sys.exit(3)
        r1 = await c.execute(
            "UPDATE bioactive_peptides SET peptide_type_code=NULL "
            "WHERE peptide_type_code = ANY($1)", NEW_CODE_LIST)
        r2 = await c.execute(
            "DELETE FROM peptide_type_categories WHERE code = ANY($1) AND dimension='peptide_type'",
            NEW_CODE_LIST)
        print(f'[ROLLBACK] 置回 NULL: {r1}；删词表行: {r2}')
        await c.close()
        return

    # 读全部 NULL 行
    rows = await c.fetch(
        "SELECT id, source_protein sp, source_organism org, food_material_id fmid, origin_kingdom ok "
        "FROM bioactive_peptides WHERE peptide_type_code IS NULL")
    print(f'[范围] bioactive_peptides NULL 行 = {len(rows)}')

    # 逐行分类
    buckets = {}
    plan = []
    for r in rows:
        code = classify(r['sp'], r['org'])
        buckets[code] = buckets.get(code, 0) + 1
        plan.append({'id': r['id'], 'sp': r['sp'], 'org': r['org'],
                     'fmid': r['fmid'], 'ok': r['ok'], 'new_code': code})
    print('[分类结果] 各桶行数:')
    for cd in NEW_CODE_LIST:
        print(f'   {cd:18s}: {buckets.get(cd, 0)}')
    total = sum(buckets.get(cd, 0) for cd in NEW_CODE_LIST)
    print(f'   合计 = {total}（应 = {len(rows)} = 900）{"✓" if total == len(rows) else "✗ 不闭合!"}')
    print('[期望] SYNTHETIC=100 NON-FOOD-PROTEIN=44 NON-FOOD-SPECIES=6 FOOD-UNRESOLVED=125 UNRESOLVED=625')

    # 词表现有 code（FK 预检 + 冲突检测）
    existing = set(r['code'] for r in await c.fetch("SELECT code FROM peptide_type_categories"))
    for cd in NEW_CODE_LIST:
        if cd in existing:
            print(f'[WARN] 词表已存在 code={cd}（ON CONFLICT DO NOTHING 幂等）')

    if not a.apply:
        print('\n[dry-run] 未写库。加 --apply --yes-i-know 执行。')
        await c.close()
        return

    if not a.yes_i_know:
        print('[REFUSING] --apply 需 --yes-i-know（先 dry-run 核对）')
        await c.close()
        sys.exit(3)

    # 1) 词表 INSERT（幂等）
    for x in NEW_CODES:
        await c.execute("""
            INSERT INTO peptide_type_categories
              (code, name_cn, name_en, parent_code, dimension, definition, examples,
               sort_order, is_active, source)
            VALUES ($1,$2,$3,$4,'peptide_type',$5,$6,$7,true,'curated')
            ON CONFLICT (code) DO NOTHING""",
            x['code'], x['name_cn'], x['name_en'], x['parent_code'],
            x['definition'], x['examples'], x['sort_order'])
    print(f'[词表] INSERT ... ON CONFLICT DO NOTHING 完成（{len(NEW_CODES)} 码）')

    # 2) 备份
    with open('scripts/backfill_type_100pct_backup.json', 'w', encoding='utf-8') as f:
        json.dump({'generated_at': datetime.datetime.utcnow().isoformat() + 'Z',
                   'note': 'peptide_type_code 89.35%->100% 诚实语义桶回填备份，原值全为 NULL',
                   'rows': plan}, f, ensure_ascii=False, indent=2)
    print(f'[BACKUP] {len(plan)} 行 -> scripts/backfill_type_100pct_backup.json')

    # 3) 逐桶 UPDATE（恒带 IS NULL；按 dry-run 分类出的 id 集合，保证与核对结果完全一致）
    for cd in NEW_CODE_LIST:
        ids = [p['id'] for p in plan if p['new_code'] == cd]
        if ids:
            n = await c.execute(
                "UPDATE bioactive_peptides SET peptide_type_code=$1 "
                "WHERE peptide_type_code IS NULL AND id = ANY($2)", cd, ids)
            print(f'  [APPLY] {cd:18s}: {n}')

    # 4) 验证
    filled = await c.fetchval("SELECT COUNT(*) FROM bioactive_peptides WHERE peptide_type_code IS NOT NULL")
    tot = await c.fetchval("SELECT COUNT(*) FROM bioactive_peptides")
    print(f'\n[验证] 已填={filled}/{tot} 覆盖率={round(filled/tot*100,2)}%')
    await c.close()

asyncio.run(main())
