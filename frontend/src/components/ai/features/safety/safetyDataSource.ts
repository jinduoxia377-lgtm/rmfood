/**
 * 安全判定的「数据来源」摘要（R6）
 *
 * 背景：R6 把安全检查从「全部硬编码规则」改成「数据库真实档案优先 + 规则兜底」，
 * 于是同一个「通过」可能是两种完全不同的可信度：
 *   1. 数据库里有真实毒性/禁忌/剂量档案 → 结论有据可查；
 *   2. 数据库没有该药材档案，只靠药典硬编码红线兜底 → 只能说「没命中红线」；
 *   3. 该成分连药材都不是（维生素C/碳酸钙…）→ 剂量维度根本没校验。
 *
 * 后端已在 ``data_sources`` / ``checks.toxicity.dosage_unchecked_ingredients``
 * 里给出这些事实，本模块把它们翻译成用户可读的提示，**不猜测、不补默认值**：
 * 后端没给的字段就显示「未知」，绝不显示成「全部已校验」。
 */

export interface SafetyDataSourceSummary {
  /** 是否用到了数据库真实安全档案 */
  dbLoaded: boolean;
  /** 有数据库档案的成分名 */
  dbProfileNames: string[];
  /** 数据库里查不到、无法判定的成分（非药材/未收录） */
  uncheckedIngredients: string[];
  /** 是药材但缺剂量上限、剂量维度未校验的成分 */
  dosageUnchecked: string[];
  /** 毒性数据来自数据库「有毒/小毒」级的成分（仅提示，不阻断） */
  toxicFromDb: string[];
  /**
   * R8 新增：配伍禁忌的证据覆盖口径。
   *
   * 后端把「结构化 8 对 / 禁忌文本新增 15 对 / 合并 23 对」三个数字如实透出，
   * 目的是让用户能判断「没提示配伍禁忌」到底是**查过且没有**，
   * 还是**证据面本来就窄**。缺字段时为 null，不补零。
   */
  antagonism: SafetyAntagonismCoverage | null;
  /**
   * R9 新增：非药对型提示（类别型对象 / 「X 反 Y」古语 / 「服 X 者不可食」）。
   *
   * 这些落不到具体药对，**不阻断**，但必须让用户看到——
   * 「没有提示」要能区分「查过没有」与「没查」。
   */
  advisories: SafetyAntagonismAdvisory[];
  /** R9 新增：四项「确实缺失」的披露（缺字段时为 null，不补零） */
  dataCompleteness: SafetyDataCompleteness | null;
  /** R9 新增：哪些药材的 extra_knowledge 含填充默认值字段（不可用于判定） */
  fillerFieldsByHerb: Record<string, string[]>;
  /** 需要展示的提示行（key 为 i18n 键，params 为插值） */
  notes: Array<{ key: string; params: Record<string, string>; tone: 'info' | 'warn' | 'muted' }>;
}

/** 配伍禁忌证据覆盖（字段全部来自后端 ``data_sources.antagonism_counts``） */
export interface SafetyAntagonismCoverage {
  structuredPairs: number;
  textNewPairs: number;
  mergedPairs: number;
  mergedPairing: number;
  mergedDietary: number;
  excludedCategories: number;
  hardcodedRedLinePairs: number;
  /**
   * R9：药典 28 对红线里，数据能佐证多少对 / 只剩硬编码兜底多少对。
   * 缺字段时为 null（不补零）——不补零是刻意为之：半套数字比没有数字更容易误导。
   */
  redlineCorroborated: number | null;
  redlineOnly: number | null;
}

/** 非药对型提示（R9） */
export interface SafetyAntagonismAdvisory {
  herb: string;
  kind: string;
  partner: string;
  subjectSurface: string | null;
  relatedObjects: string[];
  evidence: string | null;
  blocking: boolean;
}

/** 四项「确实缺失」的披露（R9） */
export interface SafetyDataCompleteness {
  tpsaTotal: number;
  tpsaMissing: number;
  alogpMissing: number;
  dosageMissing: number;
  dosageFillerRows: number;
  dosageRealRows: number;
  severeLevelAvailable: boolean;
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * 解析配伍禁忌覆盖口径。
 *
 * 只要后端没给出完整的七个数字就返回 null —— 半套数字比没有数字更容易误导。
 */
export function parseAntagonismCoverage(raw: unknown): SafetyAntagonismCoverage | null {
  if (!raw || typeof raw !== 'object') return null;
  const counts = raw as Record<string, unknown>;
  const structuredPairs = asNumber(counts.structured_pairs);
  const textNewPairs = asNumber(counts.text_new_pairs);
  const mergedPairs = asNumber(counts.merged_pairs);
  const mergedPairing = asNumber(counts.merged_pairing);
  const mergedDietary = asNumber(counts.merged_dietary);
  const excludedCategories = asNumber(counts.excluded_category_objects);
  const hardcodedRedLinePairs = asNumber(counts.hardcoded_red_line_pairs);
  if (
    structuredPairs === null
    || textNewPairs === null
    || mergedPairs === null
    || mergedPairing === null
    || mergedDietary === null
    || excludedCategories === null
    || hardcodedRedLinePairs === null
  ) {
    return null;
  }
  return {
    structuredPairs,
    textNewPairs,
    mergedPairs,
    mergedPairing,
    mergedDietary,
    excludedCategories,
    hardcodedRedLinePairs,
    // R9：这两个是可选的（后端旧版本没有），缺了就 null，不补零
    redlineCorroborated: asNumber(counts.hardcoded_red_line_corroborated),
    redlineOnly: asNumber(counts.hardcoded_red_line_only),
  };
}

/** 解析非药对型提示（R9）。任何字段缺失都降级，不编造。 */export function parseAntagonismAdvisories(raw: unknown): SafetyAntagonismAdvisory[] {
  if (!Array.isArray(raw)) return [];
  const out: SafetyAntagonismAdvisory[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const herb = typeof obj.herb === 'string' ? obj.herb : '';
    const kind = typeof obj.kind === 'string' ? obj.kind : '';
    if (!herb || !kind) continue;
    out.push({
      herb,
      kind,
      partner: typeof obj.partner === 'string' ? obj.partner : '',
      subjectSurface: typeof obj.subject_surface === 'string' ? obj.subject_surface : null,
      relatedObjects: asStringArray(obj.related_objects),
      evidence: typeof obj.evidence === 'string' ? obj.evidence : null,
      blocking: obj.blocking === true,
    });
  }
  return out;
}

/** 解析四项「确实缺失」的披露（R9）。缺字段返回 null，不补零。 */
export function parseDataCompleteness(raw: unknown): SafetyDataCompleteness | null {
  if (!raw || typeof raw !== 'object') return null;
  const items = ((raw as Record<string, unknown>).items ?? {}) as Record<string, any>;
  const tpsa = (items.tpsa ?? {}) as Record<string, unknown>;
  const alogp = (items.alogp ?? {}) as Record<string, unknown>;
  const dosage = (items.dosage ?? {}) as Record<string, unknown>;
  const severe = (items.severe ?? {}) as Record<string, unknown>;
  const tpsaTotal = asNumber(tpsa.total_rows);
  const tpsaMissing = asNumber(tpsa.missing);
  const alogpMissing = asNumber(alogp.missing);
  const dosageMissing = asNumber(dosage.missing);
  if (tpsaTotal === null || tpsaMissing === null || alogpMissing === null || dosageMissing === null) {
    return null;
  }
  return {
    tpsaTotal,
    tpsaMissing,
    alogpMissing,
    dosageMissing,
    dosageFillerRows: asNumber(dosage.filler_default_rows) ?? 0,
    dosageRealRows: asNumber(dosage.real_dosage_rows) ?? 0,
    severeLevelAvailable: severe.level_available === true,
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
}

/**
 * 从安全结果里提取数据来源摘要。
 *
 * 容错策略：任何字段缺失都降级为空数组 / false，绝不把「没有数据」当成
 * 「数据齐全」。这是本模块存在的意义，也是 R6 反复强调的口径。
 */
export function summarizeSafetyDataSource(result: unknown): SafetyDataSourceSummary {
  const root = (result ?? {}) as Record<string, any>;
  const sources = (root.data_sources ?? {}) as Record<string, any>;
  const checks = (root.checks ?? {}) as Record<string, any>;

  const dbLoaded = sources.db_safety_profiles_loaded === true;
  const dbProfileNames = asStringArray(sources.db_profile_names);
  const uncheckedIngredients = asStringArray(sources.not_evaluated);

  const toxicity = (checks.toxicity ?? {}) as Record<string, any>;
  const dosageUnchecked = asStringArray(toxicity.dosage_unchecked_ingredients);
  const toxicFromDb = asStringArray(toxicity.toxic_from_db);

  const notes: SafetyDataSourceSummary['notes'] = [];

  if (dbLoaded) {
    notes.push({
      key: 'ai.safety.dataSource.dbLoaded',
      params: { count: String(dbProfileNames.length) },
      tone: 'info',
    });
  } else {
    notes.push({ key: 'ai.safety.dataSource.ruleOnly', params: {}, tone: 'muted' });
  }

  if (uncheckedIngredients.length > 0) {
    notes.push({
      key: 'ai.safety.dataSource.unchecked',
      params: { names: uncheckedIngredients.join('、') },
      tone: 'warn',
    });
  }

  if (dosageUnchecked.length > 0) {
    notes.push({
      key: 'ai.safety.dataSource.dosageUnchecked',
      params: { names: dosageUnchecked.join('、') },
      tone: 'warn',
    });
  }

  if (toxicFromDb.length > 0) {
    notes.push({
      key: 'ai.safety.dataSource.toxicFromDb',
      params: { names: toxicFromDb.join('、') },
      tone: 'warn',
    });
  }

  const antagonism = parseAntagonismCoverage(sources.antagonism_counts);
  if (antagonism && antagonism.mergedPairs > 0) {
    notes.push({
      key: 'ai.safety.dataSource.antagonismCoverage',
      params: {
        structured: String(antagonism.structuredPairs),
        textNew: String(antagonism.textNewPairs),
        merged: String(antagonism.mergedPairs),
        pairing: String(antagonism.mergedPairing),
        dietary: String(antagonism.mergedDietary),
      },
      tone: 'info',
    });
  }
  if (antagonism && antagonism.excludedCategories > 0) {
    notes.push({
      key: 'ai.safety.dataSource.antagonismExcluded',
      params: { count: String(antagonism.excludedCategories) },
      tone: 'muted',
    });
  }

  // R9：药典 28 对红线里数据无法佐证的对（只能靠硬编码兜底）。
  // 这个缺口必须说出来——「红线 28 对，数据只证实 8 对」比含糊的「已校验」诚实。
  if (antagonism && antagonism.redlineOnly !== null && antagonism.redlineOnly > 0) {
    notes.push({
      key: 'ai.safety.dataSource.antagonismRedlineGap',
      params: {
        redline: String(antagonism.hardcodedRedLinePairs),
        corroborated: String(antagonism.redlineCorroborated ?? 0),
        only: String(antagonism.redlineOnly),
      },
      tone: 'muted',
    });
  }

  // R9：非药对型提示（类别型对象 / 古语 / 服药期间忌食），一律不阻断。
  const advisories = parseAntagonismAdvisories(sources.antagonism_advisories);
  if (advisories.length > 0) {
    const herbs = Array.from(new Set(advisories.map((a) => a.herb))).join('、');
    notes.push({
      key: 'ai.safety.dataSource.antagonismAdvisories',
      params: { count: String(advisories.length), herbs },
      tone: 'info',
    });
  }

  // R9：四项「确实缺失」的披露（TPSA 全库缺失 / alogP 缺 103 / 剂量缺 28 / severe 无分级）
  const dataCompleteness = parseDataCompleteness(sources.data_completeness);
  if (dataCompleteness && (dataCompleteness.tpsaMissing > 0 || dataCompleteness.alogpMissing > 0
    || dataCompleteness.dosageMissing > 0)) {
    notes.push({
      key: 'ai.safety.dataSource.dataCompleteness',
      params: {
        tpsa: String(dataCompleteness.tpsaMissing),
        tpsaTotal: String(dataCompleteness.tpsaTotal),
        alogp: String(dataCompleteness.alogpMissing),
        dosage: String(dataCompleteness.dosageMissing),
      },
      tone: 'muted',
    });
  }

  // R9：剂量覆盖率的真实成分——95.4% 里 532/584 是 (3, 15) 默认填充对
  if (dataCompleteness && dataCompleteness.dosageFillerRows > 0) {
    notes.push({
      key: 'ai.safety.dataSource.dosageFiller',
      params: {
        filler: String(dataCompleteness.dosageFillerRows),
        real: String(dataCompleteness.dosageRealRows),
      },
      tone: 'warn',
    });
  }

  // R9：哪些药材的 extra_knowledge 含填充默认值字段（不可用于判定）
  const rawFiller = (sources.filler_fields_by_herb ?? {}) as Record<string, unknown>;
  const fillerFieldsByHerb: Record<string, string[]> = {};
  for (const [herb, fields] of Object.entries(rawFiller)) {
    const list = asStringArray(fields);
    if (list.length > 0) fillerFieldsByHerb[herb] = list;
  }
  if (Object.keys(fillerFieldsByHerb).length > 0) {
    const herbs = Object.keys(fillerFieldsByHerb).join('、');
    notes.push({
      key: 'ai.safety.dataSource.fillerFields',
      params: { herbs },
      tone: 'muted',
    });
  }

  return {
    dbLoaded,
    dbProfileNames,
    uncheckedIngredients,
    dosageUnchecked,
    toxicFromDb,
    antagonism,
    advisories,
    dataCompleteness,
    fillerFieldsByHerb,
    notes,
  };
}
