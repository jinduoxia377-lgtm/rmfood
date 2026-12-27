import { describe, expect, it } from 'vitest'

import { summarizeSafetyDataSource } from '../safetyDataSource'

describe('summarizeSafetyDataSource', () => {
  it('数据库档案命中时给出 dbLoaded 提示', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        db_safety_profiles_loaded: true,
        db_profile_names: ['桃仁', '甘草'],
        not_evaluated: [],
      },
    })
    expect(summary.dbLoaded).toBe(true)
    expect(summary.dbProfileNames).toEqual(['桃仁', '甘草'])
    expect(summary.notes[0].key).toBe('ai.safety.dataSource.dbLoaded')
    expect(summary.notes[0].params.count).toBe('2')
  })

  it('数据库未加载时明确标注「仅规则兜底」，不冒充数据库结论', () => {
    const summary = summarizeSafetyDataSource({ data_sources: { db_safety_profiles_loaded: false } })
    expect(summary.dbLoaded).toBe(false)
    expect(summary.notes[0].key).toBe('ai.safety.dataSource.ruleOnly')
    expect(summary.notes[0].tone).toBe('muted')
  })

  it('非药材输入进入未校验列表', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        db_safety_profiles_loaded: true,
        db_profile_names: [],
        not_evaluated: ['维生素C', '碳酸钙'],
      },
    })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.unchecked')
    expect(note?.params.names).toBe('维生素C、碳酸钙')
    expect(note?.tone).toBe('warn')
  })

  it('缺剂量上限的成分单独提示「剂量未校验」', () => {
    const summary = summarizeSafetyDataSource({
      checks: { toxicity: { dosage_unchecked_ingredients: ['鹿茸'] } },
    })
    expect(summary.dosageUnchecked).toEqual(['鹿茸'])
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.dosageUnchecked')).toBe(true)
  })

  it('数据库标注的有毒药材只提示不阻断', () => {
    const summary = summarizeSafetyDataSource({
      checks: { toxicity: { toxic_from_db: ['半夏'] } },
    })
    expect(summary.toxicFromDb).toEqual(['半夏'])
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.toxicFromDb')).toBe(true)
  })

  it('字段缺失一律降级为空，绝不当成「数据齐全」', () => {
    for (const input of [null, undefined, {}, { data_sources: null, checks: null }]) {
      const summary = summarizeSafetyDataSource(input)
      expect(summary.dbLoaded).toBe(false)
      expect(summary.dbProfileNames).toEqual([])
      expect(summary.uncheckedIngredients).toEqual([])
      expect(summary.dosageUnchecked).toEqual([])
      expect(summary.toxicFromDb).toEqual([])
      expect(summary.antagonism).toBeNull()
      // 仍然会给出「仅规则兜底」，不会静默显示为安全
      expect(summary.notes[0].key).toBe('ai.safety.dataSource.ruleOnly')
    }
  })

  it('忽略非字符串/空字符串元素', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { db_safety_profiles_loaded: true, not_evaluated: ['甘草', '', 3, null, '  '] },
    })
    expect(summary.uncheckedIngredients).toEqual(['甘草'])
  })

  it('notes 顺序稳定：来源 → 未校验 → 剂量 → 有毒', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { db_safety_profiles_loaded: true, not_evaluated: ['A'] },
      checks: { toxicity: { dosage_unchecked_ingredients: ['B'], toxic_from_db: ['C'] } },
    })
    expect(summary.notes.map(item => item.key)).toEqual([
      'ai.safety.dataSource.dbLoaded',
      'ai.safety.dataSource.unchecked',
      'ai.safety.dataSource.dosageUnchecked',
      'ai.safety.dataSource.toxicFromDb',
    ])
  })

  // ── R8：配伍禁忌证据面 ───────────────────────────────────────────

  const FULL_COUNTS = {
    structured_pairs: 8,
    structured_herbs: 4,
    text_pairs: 22,
    text_pairing: 14,
    text_dietary: 8,
    text_new_pairs: 15,
    text_new_pairing: 7,
    text_new_dietary: 8,
    merged_pairs: 23,
    merged_pairing: 15,
    merged_dietary: 8,
    duplicates_structured_and_text: 7,
    excluded_category_objects: 2,
    hardcoded_red_line_pairs: 28,
    rows_scanned: 166,
  }

  it('配伍禁忌三口径如实透出，让用户能判断证据面宽窄', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { db_safety_profiles_loaded: true, antagonism_counts: FULL_COUNTS },
    })
    expect(summary.antagonism).not.toBeNull()
    expect(summary.antagonism?.mergedPairs).toBe(23)
    expect(summary.antagonism?.mergedPairing).toBe(15)
    expect(summary.antagonism?.hardcodedRedLinePairs).toBe(28)

    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.antagonismCoverage')
    expect(note).toBeDefined()
    expect(note?.tone).toBe('info')
    expect(note?.params).toEqual({
      structured: '8',
      textNew: '15',
      merged: '23',
      pairing: '15',
      dietary: '8',
    })
  })

  it('口径不完整时返回 null，不用半套数字误导用户', () => {
    const { merged_pairs: _drop, ...partial } = FULL_COUNTS
    const summary = summarizeSafetyDataSource({
      data_sources: { antagonism_counts: partial },
    })
    expect(summary.antagonism).toBeNull()
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.antagonismCoverage')).toBe(false)
  })

  it('泛指类别型禁忌单独说明已被排除', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { antagonism_counts: FULL_COUNTS },
    })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.antagonismExcluded')
    expect(note?.params.count).toBe('2')
    expect(note?.tone).toBe('muted')
  })

  it('排除数为 0 时不弹多余提示', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        antagonism_counts: { ...FULL_COUNTS, excluded_category_objects: 0 },
      },
    })
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.antagonismExcluded')).toBe(false)
  })

  it('合并对数为 0 时不声称「有配伍禁忌证据」', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        antagonism_counts: { ...FULL_COUNTS, merged_pairs: 0, merged_pairing: 0, merged_dietary: 0 },
      },
    })
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.antagonismCoverage')).toBe(false)
  })

  // ───────────── R9：非药对型提示 + 红线缺口 ─────────────

  it('非药对型提示被解析出来，且不阻断', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        antagonism_advisories: [
          {
            herb: '橘皮',
            kind: 'category',
            partner: '耗气药',
            subject_surface: '橘皮',
            related_objects: [],
            evidence: '气味辛温，能耗真气，忌与耗气药同用',
            blocking: false,
          },
          {
            herb: '榧子',
            kind: 'classical_saying',
            partner: '绿豆',
            subject_surface: '榧子皮',
            related_objects: [],
            evidence: '榧子皮反绿豆，能杀人也',
            blocking: false,
          },
        ],
      },
    })
    expect(summary.advisories).toHaveLength(2)
    expect(summary.advisories[1].subjectSurface).toBe('榧子皮')
    expect(summary.advisories.every(a => a.blocking === false)).toBe(true)
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.antagonismAdvisories')
    expect(note?.params.count).toBe('2')
    expect(note?.params.herbs).toBe('橘皮、榧子')
  })

  it('没有提示时不弹多余条目', () => {
    const summary = summarizeSafetyDataSource({ data_sources: { antagonism_advisories: [] } })
    expect(summary.advisories).toEqual([])
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.antagonismAdvisories')).toBe(false)
  })

  it('红线缺口：数据佐证 8 对、兜底 20 对时给出说明', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: {
        antagonism_counts: {
          ...FULL_COUNTS,
          hardcoded_red_line_corroborated: 8,
          hardcoded_red_line_only: 20,
        },
      },
    })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.antagonismRedlineGap')
    expect(note?.params.redline).toBe('28')
    expect(note?.params.corroborated).toBe('8')
    expect(note?.params.only).toBe('20')
  })

  it('红线缺口字段缺失时不补零、不弹提示', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { antagonism_counts: FULL_COUNTS },
    })
    expect(summary.antagonism?.redlineOnly).toBeNull()
    expect(summary.antagonism?.redlineCorroborated).toBeNull()
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.antagonismRedlineGap')).toBe(false)
  })

  // ───────────── R9：四项「确实缺失」的披露 ─────────────

  const COMPLETENESS = {
    items: {
      tpsa: { total_rows: 612, missing: 612, available: false },
      alogp: { total_rows: 612, available_count: 509, missing: 103 },
      dosage: { total_rows: 612, available_count: 128, missing: 484, filler_default_rows: 532, real_dosage_rows: 128 },
      severe: { available: false, level_available: false },
    },
  }

  it('四项缺失逐项透出', () => {
    const summary = summarizeSafetyDataSource({ data_sources: { data_completeness: COMPLETENESS } })
    expect(summary.dataCompleteness).toEqual({
      tpsaTotal: 612,
      tpsaMissing: 612,
      alogpMissing: 103,
      dosageMissing: 484,
      dosageFillerRows: 532,
      dosageRealRows: 128,
      severeLevelAvailable: false,
    })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.dataCompleteness')
    expect(note?.params.tpsa).toBe('612')
    expect(note?.params.alogp).toBe('103')
    expect(note?.params.dosage).toBe('484')
  })

  it('剂量覆盖率里的填充默认值单独提示', () => {
    const summary = summarizeSafetyDataSource({ data_sources: { data_completeness: COMPLETENESS } })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.dosageFiller')
    expect(note?.params.filler).toBe('532')
    expect(note?.params.real).toBe('128')
    expect(note?.tone).toBe('warn')
  })

  it('药材级填充字段被列出', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { filler_fields_by_herb: { 枸杞子: ['dosage_max', 'dosage_step'], 黄芪: ['dosage_step'] } },
    })
    expect(summary.fillerFieldsByHerb).toEqual({
      枸杞子: ['dosage_max', 'dosage_step'],
      黄芪: ['dosage_step'],
    })
    const note = summary.notes.find(item => item.key === 'ai.safety.dataSource.fillerFields')
    expect(note?.params.herbs).toBe('枸杞子、黄芪')
  })

  it('填充字段为空对象时不弹提示', () => {
    const summary = summarizeSafetyDataSource({ data_sources: { filler_fields_by_herb: {} } })
    expect(summary.fillerFieldsByHerb).toEqual({})
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.fillerFields')).toBe(false)
  })

  it('缺失字段不全时不弹提示、不补零', () => {
    const summary = summarizeSafetyDataSource({
      data_sources: { data_completeness: { items: { tpsa: { total_rows: 612, missing: 612 } } } },
    })
    expect(summary.dataCompleteness).toBeNull()
    expect(summary.notes.some(item => item.key === 'ai.safety.dataSource.dataCompleteness')).toBe(false)
  })
})
