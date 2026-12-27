/**
 * PeptideCatalogDetailPage — 食源活性多肽详情页
 *
 * 路由：/peptide-dictionary/:code（莱茵编号，如 LP-13；含 /en、/de 前缀版本）
 * 访问：公开，无需登录
 * 版式参考：https://www.glbiochem.co.jp/zh/dictionary/soy-peptide
 *
 * 信息架构按《食源活性多肽详情页·信息架构与去重规范 v1》
 * （docs/design/peptide-dictionary-ia-spec-v1.md）落地：
 *
 *   hero（编号/分类/名称/证据档 chip/判定 chip/可标 chip/摘要）
 *   01 本篇要点        → 要点与判断
 *   02 作用与证据      → 作用与证据等级、人体证据评述
 *   03 可标边界        → 可写与禁写、注册路径
 *   04 工艺与质量      → 莱茵工艺、工艺与检测要点、质量与放行
 *   05 安全与法规      → 安全性与注意事项、法规与定位
 *   页脚               → 数据来源与免责声明
 *
 * 去重约定（规范 §4「单键单归属」）：
 * - HIDDEN_FIELD_KEYS 里的键一律不上屏，数据仍留在 peptide-catalog.json；
 * - 每个区块只渲染白名单内的键，不靠数据顺序，避免新增字段时自动落进某个区块；
 * - 摘要只出现一次（hero），originNote 与它 24/24 同文，永不渲染。
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { fetchPeptideCatalog } from '@/api/catalog';
import {
  getCatalogCategoryOfItem,
  getCatalogItem,
  getRelatedCatalogItems,
  loadPeptideCatalogI18n,
  normalizeLatinPunctuation,
} from '@/knowledge/peptideCatalog';
import { localePath } from '@/i18n/localePath';
import { Button, DetailSkeleton, EmptyState } from '@/components/ui';
import { Badge } from '@/components/ui';
import EvidenceTierGauge from '@/components/catalog/EvidenceTierGauge';
import { evidenceTierRank } from '@/pages/peptide-catalog/evidenceTier';
import CatalogDetailShell from '@/components/catalog/CatalogDetailShell';
import CatalogFieldGroup from '@/components/catalog/CatalogFieldGroup';
import {
  PeptideBlockActions,
  PeptideBlockClaims,
  PeptideBlockEvidence,
  PeptideBlockIdentity,
  PeptideBlockSequences,
  PeptideBlockBrochureClaim,
  PeptideChapter,
  PeptideToc,
} from './PeptideDictionarySections';
import {
  DICT_PREFIX,
  DICT_PROC_PREFIX,
  FIELD_PREFIX,
  dictProcessFields,
  dictToFields,
  mixedLabel,
  pickDictEntries,
  pickFields,
} from './peptideDictionaryLabels';
import type {
  CatalogDictionaryEntry,
  CatalogField,
  CatalogFieldGroup as FieldGroup,
  CatalogItem,
} from '@/types/catalog';
import { resolveMediaUrl } from '@/utils/mediaUrl';
import { usePageTitle } from '@/hooks/usePageTitle';
import PageSEO from '@/components/seo/PageSEO';

const NS = 'pages.peptideCatalog';
const ROUTE = '/peptide-dictionary';

/**
 * 表头文案来自 i18n（`tableHeads.<catalogFieldKey>`，数组）。
 * i18n 缺失时回退数据层的中文兜底表头，避免 en/de 页渲染出中文表头或键名。
 */
function readTableHead(raw: unknown, fallback: string[] | undefined): string[] | undefined {
  return Array.isArray(raw) && raw.every((cell) => typeof cell === 'string')
    ? (raw as string[])
    : fallback;
}

/**
 * 停渲染键（规范 §5 停渲染键汇总，共 10 个）：
 * originNote 与摘要同文；nameEn 由 hero 承载；evidenceRaw 24/24 以证据档 chip 开头；
 * allergenLabel 四段被安全区块与 targetStandard 覆盖；claimDetail 是两份清单的拼接串；
 * claimBoundary 三段被档位 chip、禁写清单与注册路径覆盖；materialCategory 是 categoryCn 的子串；
 * regulatoryFeasibility 是 legality 的一句话缩写；marker 由更精确的 releaseMarker 承载。
 */
const HIDDEN_FIELD_KEYS = [
  'nameEn',
  'originNote',
  'evidenceRaw',
  'allergenLabel',
  'claimDetail',
  'claimBoundary',
  'materialCategory',
  'regulatoryFeasibility',
  'marker',
];

/**
 * 按条目停渲染的键（内部口吻 / 商业条款 / 内部文件引用）
 *
 * 触发词：本司、莱茵文件、莱茵无、若莱茵、莱茵坚持、报告 R1.0、
 * 内部技术代号、万元、侧线、封存、选题、产线、排产、《基线》、基线 §。
 *
 * 与 HIDDEN_FIELD_KEYS 的区别：那份是全站通用的"这段信息别处已有"，
 * 这份是"这一段对外不能说"——外购/自产定位、成本量级、侧线占比、
 * 内部质控口径、内部报告编号、按产能排产的判断，都不属于公开辞条。
 * 数据一个字节都不改，只是不上屏；detailSectionOwnership 门禁会扫全页文本，
 * 出现触发词即失败，漏配会被立刻抓住。
 */
const ITEM_HIDDEN_KEYS: Record<string, string[]> = {
  'LP-01': ['processOverview'],
  'LP-02': ['compliance.legality', 'compliance.naming'],
  'LP-05': ['processOverview'],
  'LP-10': ['processOverview'],
  'LP-12': ['compliance.trade'],
  'LP-13': [
    'layerDefinition',
    'processNotes.mwDistribution',
    'processNotes.stability',
    'qualityAttributes',
  ],
  'LP-14': ['compliance.trade', 'processOverview'],
  'LP-16': ['processOverview'],
  'LP-17': ['layerDefinition'],
  'LP-18': ['processOverview'],
  'LP-19': ['processOverview'],
  'LP-20': ['processConstraintNote'],
  'LP-21': ['compliance.trade'],
  'LP-23': ['processOverview'],
  'LP-24': [
    'compliance.additives',
    'compliance.legality',
    'dict.claimWritable',
    'layerDefinition',
    'processNotes.mwDistribution',
    'processNotes.stability',
    'source',
  ],
};

/** 区块 id（锚点 + 目录）：与 PeptideBlock / CatalogFieldGroup 的 id 一一对应 */
const BLOCK_IDS = {
  identity: 'block-identity',
  actions: 'block-actions',
  evidence: 'block-evidence',
  sequences: 'block-sequences',
  brochure: 'block-brochure',
  claims: 'block-claims',
  process: 'block-process',
  testing: 'block-testing',
  quality: 'block-quality',
  safety: 'block-safety',
  regulatory: 'block-regulatory',
} as const;

/** 章节 id */
const CHAPTER_IDS = {
  overview: 'chapter-overview',
  evidence: 'chapter-evidence',
  claims: 'chapter-claims',
  process: 'chapter-process',
  safety: 'chapter-safety',
} as const;


/** 词典式区块的数据译文：只替换已翻译的字段，其余保持中文原文。 */
function localizeDictionary(
  dic: CatalogItem['catalogItemDictionary'],
  tr:
    | {
        actions?: { action?: string; detail?: string; stage?: string }[];
        claimWritable?: string[];
        claimForbidden?: string[];
        evidenceQuality?: string;
        compliance?: { key: string; value?: string }[];
        processNotes?: { key: string; value?: string }[];
        definition?: string;
      }
    | undefined,
): CatalogItem['catalogItemDictionary'] {
  if (!dic || !tr) return dic;
  return {
    ...dic,
    actions: tr.actions
      ? dic.actions?.map((action, index) => ({ ...action, ...(tr.actions?.[index] ?? {}) }))
      : dic.actions,
    claimWritable: tr.claimWritable ?? dic.claimWritable,
    claimForbidden: tr.claimForbidden ?? dic.claimForbidden,
    evidenceQuality: tr.evidenceQuality ?? dic.evidenceQuality,
    definition: tr.definition ?? dic.definition,
    compliance:
      dic.compliance && tr.compliance
        ? dic.compliance.map((entry) => ({
            ...entry,
            value: tr.compliance?.find((x) => x.key === entry.key)?.value ?? entry.value,
          }))
        : dic.compliance,
    processNotes:
      dic.processNotes && tr.processNotes
        ? dic.processNotes.map((entry) => ({
            ...entry,
            value: tr.processNotes?.find((x) => x.key === entry.key)?.value ?? entry.value,
          }))
        : dic.processNotes,
  };
}


/** 非中文页：递归把无汉字字符串中的中文标点换成西文标点。 */
function normalizePunctuationDeep<T>(value: T): T {
  if (typeof value === 'string') return normalizeLatinPunctuation(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => normalizePunctuationDeep(v)) as unknown as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, normalizePunctuationDeep(v)]),
    ) as T;
  }
  return value;
}

export default function PeptideCatalogDetailPage() {
  const { code } = useParams<{ code: string }>();
  const { t, i18n } = useTranslation();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['catalog', 'peptide'],
    queryFn: fetchPeptideCatalog,
    staleTime: Infinity,
  });

  const { data: translation } = useQuery({
    queryKey: ['catalog', 'peptide', 'i18n', i18n.language],
    queryFn: () => loadPeptideCatalogI18n(i18n.language),
    staleTime: Infinity,
  });

  const item = useMemo(() => {
    const base = data && code ? getCatalogItem(data, code) : null;
    if (!base) return base;
    const nonZh = !i18n.language.toLowerCase().startsWith('zh');
    const tr = translation?.items?.[base.catalogItemCode];
    if (!tr) return nonZh ? normalizePunctuationDeep(base) : base;
    const localized = {
      ...base,
      catalogItemSummary: tr.summary ?? base.catalogItemSummary,
      catalogItemTags: (base.catalogItemTags ?? []).map((tag) => ({
        ...tag,
        catalogTagLabel: translation.tags?.[tag.catalogTagLabel] ?? tag.catalogTagLabel,
      })),
      catalogItemDetailFields: base.catalogItemDetailFields.map((field) => {
        const translated = tr.fields?.[field.catalogFieldKey];
        let next = translated ? { ...field, catalogFieldValue: translated } : field;
        if (field.catalogFieldKey === 'sequenceTable' && translation.values && next.catalogFieldTable) {
          const table = next.catalogFieldTable;
          next = {
            ...next,
            catalogFieldTable: {
              ...table,
              catalogFieldTableRows: table.catalogFieldTableRows.map((row) =>
                row.map((cell) => translation.values?.[cell] ?? cell),
              ),
            },
          };
        }
        // 画册级条目的「企业画册宣称」表：内容在 catalogFieldTable 里，
        // 译文按行给出 [行名, 值]，逐行整行替换（长度不等则保持原文，不猜对齐）。
        if (field.catalogFieldKey === 'brochureClaim' && tr.brochureTable && next.catalogFieldTable) {
          const table = next.catalogFieldTable;
          const localized = tr.brochureTable;
          if (localized.length === table.catalogFieldTableRows.length) {
            next = {
              ...next,
              catalogFieldTable: {
                ...table,
                catalogFieldTableRows: localized.map((row) => [row[0], row[1]]),
              },
            };
          }
        }
        return next;
      }),
      catalogItemDictionary: localizeDictionary(base.catalogItemDictionary, tr.dict),
    };
    return nonZh ? normalizePunctuationDeep(localized) : localized;
  }, [data, code, translation, i18n.language]);
  const category = useMemo(
    () => (data && item ? getCatalogCategoryOfItem(data, item.catalogItemId) : null),
    [data, item],
  );
  /**
   * 中文源 evidenceDesign：零试验标签的判定依据。
   *
   * 判定不能跟着显示语言走。画册层条目的英德译文里有
   * "no human RCT records were found" 而中文源没有这句，
   * 若按显示文本判，同一辞条会在 zh 不显示、在 en/de 显示
   * （实测 16 条跨语言不一致）。标签是合规提示，三语必须一致。
   */
  const sourceEvidenceDesign = useMemo(() => {
    const base = data && code ? getCatalogItem(data, code) : null;
    return (
      base?.catalogItemDetailFields?.find(
        (field) => field.catalogFieldKey === 'evidenceDesign',
      )?.catalogFieldValue ?? ''
    );
  }, [data, code]);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [showBackTop, setShowBackTop] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0);
      /* 接近页面底部时收起：按钮是 fixed 定位，滚到底后版权行必然
         落进它所在的右下角，德文长句会折行到按钮下面被压住。
         留 240px 余量覆盖页脚高度，避免按钮压在最后一行上。 */
      setShowBackTop(window.scrollY > 480 && max - window.scrollY > 240);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const related = useMemo(
    () => (data && item ? getRelatedCatalogItems(data, item, 5) : []),
    [data, item],
  );

  const isZh = i18n.language.toLowerCase().startsWith('zh');
  const displayName = !isZh && item?.catalogItemNameEn ? item.catalogItemNameEn : item?.catalogItemName ?? '';
  const displayNameLang = !isZh && item?.catalogItemNameEn ? undefined : 'zh-CN';
  const dataLang = isZh ? 'zh-CN' : i18n.language;

  // 标签页标题：多肽名 · 食源多肽详情 · 莱茵分子
  usePageTitle(displayName);

  const backToList = localePath(ROUTE, i18n.language);

  if (isLoading) {
    return (
      <div className="catalog-detail">
        <DetailSkeleton />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="catalog-detail catalog-state">
        <EmptyState
          variant="error"
          title={t(`${NS}.errorTitle`)}
          description={t(`${NS}.errorDesc`)}
          action={<Button onClick={() => refetch()}>{t(`${NS}.retry`)}</Button>}
        />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="catalog-detail catalog-state">
        <EmptyState
          title={t(`${NS}.notFoundTitle`)}
          description={t(`${NS}.notFoundDesc`)}
          action={
            <Button variant="outline" asChild>
              <Link to={backToList}>{t(`${NS}.backToList`)}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const dictionary = item.catalogItemDictionary ?? {};
  const allFields = item.catalogItemDetailFields;
  /** 本条目的额外停渲染集合（内部口吻 / 商业条款 / 内部文件引用） */
  const itemHidden = new Set(ITEM_HIDDEN_KEYS[item.catalogItemCode] ?? []);
  /**
   * 可写清单若通篇是写给内部看的写作指引（LP-24 的"只能作为内部技术代号"），
   * 整组不上屏；禁写清单通常仍可留，故只清可写一侧。
   */
  const claimsDictionary = itemHidden.has('dict.claimWritable')
    ? { ...dictionary, claimWritable: [] }
    : dictionary;
  const visibleFields = allFields.filter(
    (field) =>
      !HIDDEN_FIELD_KEYS.includes(field.catalogFieldKey) && !itemHidden.has(field.catalogFieldKey),
  );

  const group = (key: FieldGroup): CatalogField[] =>
    visibleFields.filter((field) => field.catalogFieldGroup === key);

  /** 词典键值对入口：按 source.key 施加本条目停渲染 */
  const dictEntries = (
    source: 'compliance' | 'processNotes',
    keys: string[],
  ): CatalogDictionaryEntry[] =>
    pickDictEntries(dictionary, source, keys).filter(
      (entry) => !itemHidden.has(`${source}.${entry.key}`),
    );

  const hasValue = (fields: CatalogField[]): boolean =>
    fields.some(
      (field) =>
        field.catalogFieldValue.trim() !== '' ||
        (field.catalogFieldTable?.catalogFieldTableRows.length ?? 0) > 0,
    );

  /** 各区块的字段（白名单取键，顺序即展示顺序） */
  // 01 简介的身份要素：只取四个身份字段。productLine 不取——它只在 2/24 有值，
  // 且其中一条带工艺段与膜分级参数，属工艺章节的事，不进简介。
  const identityFields = pickFields(group('fact'), ['source', 'sequence', 'molecularWeight', 'categoryCn']);
  const processFields = pickFields(group('process'), [
    'processOverview',
    'processConstraintNote',
    'processFit',
  ]);
  // 披露说明是免责声明，不是工艺属性：从键值表里拿出来，作为区块尾注
  const confidentialityField = pickFields(group('process'), ['confidentialityNote'])[0];
  const hasProcessFields = hasValue(processFields);
  // 少数条目（如 LP-01 停渲染 processOverview 后）工艺组只剩披露说明，
  // 此时把它留在组内当唯一一行，避免整块因"没有属性"而消失。
  // 文献级条目根本没有工艺字段，不适用该兜底，否则第 4 章会只剩一句声明。
  const hasProcessData = allFields.some((field) =>
    ['processOverview', 'qualityAttributes', 'releaseSpec'].includes(field.catalogFieldKey),
  );
  const processRows = hasProcessFields
    ? processFields
    : confidentialityField && hasProcessData
      ? [confidentialityField]
      : [];
  const qualityFields = pickFields(group('quality'), ['releaseMarker', 'qualityAttributes', 'releaseSpec']);
  /** 文献级条目的「工艺与质量口径参照…」说明：从披露说明里取，不塞进字段值，避免破坏 spec 表解析 */
  const qualityRefNote = (confidentialityField?.catalogFieldValue ?? '').match(/工艺与质量[^。]*。/)?.[0];
  const regulatoryFields = [
    ...pickFields(group('compliance'), [
      'chinaFoodUse',
      'confidenceLevel',
      'targetStandard',
      'importExportGate',
    ]),
    ...dictToFields(
      dictEntries('compliance', ['legality', 'naming', 'trade']),
      'compliance',
    ),
    ...pickFields(group('layer'), ['economics']),
  ];
  /** processNotes 入口：同样施加本条目停渲染（dictp:marker → processNotes.marker） */
  const processNoteFields = (keys: string[]): CatalogField[] =>
    dictProcessFields(dictionary, keys).filter(
      (field) =>
        !itemHidden.has(`processNotes.${field.catalogFieldKey.slice(DICT_PROC_PREFIX.length)}`),
    );
  const testingFields = processNoteFields(['marker', 'mwDistribution']);
  const safetyFields = [
    ...dictToFields(dictEntries('compliance', ['allergen', 'additives']), 'evidence'),
    ...processNoteFields(['stability']),
  ];

  /** 页内目录：只列实际会渲染的章节与区块，避免出现指向空锚点的死链 */
  /**
   * 文献级条目（LP-25 起）没有可写/禁写清单与放行规格，
   * 第 3 章若照常渲染会只剩一个标题，故与目录同口径门控。
   */
  const hasClaimsChapter =
    Boolean(claimsDictionary.claimWritable?.length || claimsDictionary.claimForbidden?.length) ||
    hasValue(qualityFields);
  /**
   * 第 4 章只在真有工艺/检测字段时出现。文献级条目没有工艺数据，
   * 若仍渲染，整章只剩一句免责声明；该声明改挂到第 1 章尾注。
   */
  const hasProcessChapter = processRows.length > 0 || hasValue(testingFields);
  const orphanDisclosure =
    !hasProcessChapter && confidentialityField ? confidentialityField.catalogFieldValue : undefined;
  /** 文献确证序列表：页面上有独立区块，目录里也要列出（此前漏了） */
  const sequenceTableField = pickFields(group('evidence'), ['sequenceTable'])[0];
  const hasSequenceTable = Boolean(
    sequenceTableField &&
      (sequenceTableField.catalogFieldTable?.catalogFieldTableRows.length ?? 0) > 0,
  );
  /** 企业画册宣称表：画册级条目（LP-61～LP-74）独有，同样进目录 */
  const brochureClaimField = pickFields(group('evidence'), ['brochureClaim'])[0];
  const hasBrochureClaim = Boolean(
    brochureClaimField &&
      (brochureClaimField.catalogFieldTable?.catalogFieldTableRows.length ?? 0) > 0,
  );
  const tocItems = [
    {
      id: CHAPTER_IDS.overview,
      title: t(`${NS}.sectionOverview`),
      children: [{ id: BLOCK_IDS.identity, title: t(`${NS}.blockIdentityTitle`) }],
    },
    {
      id: CHAPTER_IDS.evidence,
      title: t(`${NS}.sectionEvidence`),
      children: [
        ...(dictionary.actions?.length ? [{ id: BLOCK_IDS.actions, title: t(`${NS}.dictActionsTitle`) }] : []),
        ...(hasValue(pickFields(group('evidence'), ['evidenceDesign'])) || dictionary.evidenceQuality
          ? [{ id: BLOCK_IDS.evidence, title: t(`${NS}.dictEvidenceTitle`) }]
          : []),
        ...(hasSequenceTable
          ? [{
              id: BLOCK_IDS.sequences,
              title: (() => {
                const rawLabel = sequenceTableField?.catalogFieldLabel ?? '';
                if (isZh) return rawLabel || t(`${NS}.seqTableTitle`);
                const count = rawLabel.match(/（(\d+)\s*条）/);
                return `${t(`${NS}.seqTableTitle`)}${count ? ` (${count[1]})` : ''}`;
              })(),
            }]
          : []),
        ...(hasBrochureClaim
          ? [{
              id: BLOCK_IDS.brochure,
              title: isZh
                ? (brochureClaimField?.catalogFieldLabel ?? t(`${NS}.fields.brochureClaim`))
                : t(`${NS}.fields.brochureClaim`),
            }]
          : []),
      ],
    },
    {
      id: CHAPTER_IDS.claims,
      title: t(`${NS}.sectionClaims`),
      children: [
        ...(claimsDictionary.claimWritable?.length || claimsDictionary.claimForbidden?.length
          ? [{ id: BLOCK_IDS.claims, title: t(`${NS}.dictClaimTitle`) }]
          : []),
        ...(hasValue(qualityFields) ? [{ id: BLOCK_IDS.quality, title: t(`${NS}.groupQuality`) }] : []),
      ],
    },
    {
      id: CHAPTER_IDS.process,
      title: t(`${NS}.sectionProcess`),
      children: [
        ...(processRows.length > 0 ? [{ id: BLOCK_IDS.process, title: t(`${NS}.groupProcess`) }] : []),
        ...(hasValue(testingFields) ? [{ id: BLOCK_IDS.testing, title: t(`${NS}.dictProcessTitle`) }] : []),
      ],
    },
    {
      id: CHAPTER_IDS.safety,
      title: t(`${NS}.sectionSafety`),
      children: [
        ...(hasValue(regulatoryFields) ? [{ id: BLOCK_IDS.regulatory, title: t(`${NS}.dictComplianceTitle`) }] : []),
        ...(hasValue(safetyFields) ? [{ id: BLOCK_IDS.safety, title: t(`${NS}.dictSafetyTitle`) }] : []),
      ],
    },
  ]
    .filter((chapter) => chapter.children.length > 0)
    // 单块章的父子标题语义重叠（简介／身份概览），目录里折叠成一条，避免无意义的两级
    .map((chapter) => (chapter.children.length === 1 ? { ...chapter, children: [] } : chapter));

  /**
   * 分类名：en/de 优先数据自带的 `catalogCategoryNameEn`（数据层没有德文分类名，
   * 德文页因此显示英文名，属可接受回退）；缺失时回落中文并标 `lang="zh-CN"`。
   */
  const useCategoryEn = !isZh && Boolean(category?.catalogCategoryNameEn);
  const categoryName = useCategoryEn ? category?.catalogCategoryNameEn ?? '' : category?.catalogCategoryName ?? '';
  const categoryNameLang = useCategoryEn ? undefined : 'zh-CN';

  const verdict = pickFields(group('layer'), ['layerVerdict'])[0];
  const verdictDefinition = pickFields(group('layer'), ['layerDefinition'])[0];
  const claimable = pickFields(group('compliance'), ['chinaClaimable'])[0];

  /**
   * 「同上」脚注：S5 表里 LP-02/03/04 的进出口门槛写「同上」，指同表上一条
   * （LP-01：乳源进口需检疫准入）。只在本页出现该值时提示，不改数据值。
   */
  const hasSameAsAbove = regulatoryFields.some(
    (field) => field.catalogFieldKey === 'importExportGate' && field.catalogFieldValue.trim().startsWith('同上'),
  );

  const copyLabel = t(`${NS}.copyLabel`);
  const copiedLabel = t(`${NS}.copiedLabel`);

  /**
   * hero 图位：只认 4:3 的 `catalogItemHeroImageUrl`。
   *
   * 不回退 `catalogItemImageUrl`（1:1 列表卡图）：hero 是 320×240，
   * 1:1 素材套 `object-fit: cover` 会把皿沿裁掉，违反"不裁皿沿"的出图规则。
   */
  const heroImage = item.catalogItemHeroImageUrl;

  /** 表头：优先页面语言包，缺翻译时回退数据层兜底表头 */
  const resolveTableHead = (field: CatalogField): string[] | undefined =>
    readTableHead(
      t(`${NS}.tableHeads.${field.catalogFieldKey}`, { returnObjects: true }),
      field.catalogFieldTable?.catalogFieldTableHead,
    );

  const breadcrumb = (
    <>
      <Link to={backToList}>{t(`${NS}.breadcrumbRoot`)}</Link>
      <span aria-hidden="true">/</span>
      {/* 分类名与条目名都是数据值（条目名恒为中文原文），标语言让读屏用中文发音 */}
      <span lang={categoryNameLang}>{categoryName}</span>
      <span aria-hidden="true">/</span>
      <span lang={displayNameLang}>{displayName}</span>
    </>
  );

  // hero 正文：有无图位都一致，只是外层容器不同（有图时才是双栏）
  const heroContent = (
    <>
      <p className="catalog-hero__eyebrow">
        {item.catalogItemCode}
        {category ? (
          <>
            {' · '}
            <span lang={categoryNameLang}>{categoryName}</span>
          </>
        ) : null}
      </p>
      <h1 className="catalog-hero__title" lang={displayNameLang}>
        {displayName}
      </h1>
      {isZh && item.catalogItemNameEn ? <p className="catalog-hero__sub">{item.catalogItemNameEn}</p> : null}
      {/* 首屏三个结论：研究硬不硬、做不做、能不能说（规范 D1 / D2 决策） */}
      <div className="catalog-hero__verdicts">
        {item.catalogItemTags.length > 0 ? (
          <span className="catalog-hero__verdict">
            <span className="catalog-hero__verdict-label">{t(`${NS}.heroEvidenceLabel`)}</span>
            {item.catalogItemTags.map((tag) => {
              const rank = evidenceTierRank(tag.catalogTagTone);
              return (
                <span
                  key={`${tag.catalogTagLabel}-${tag.catalogTagTone}`}
                  className="ev-tier catalog-hero__tier"
                  data-tier-rank={rank ?? undefined}
                >
                  {rank ? (
                    <EvidenceTierGauge
                      rank={rank}
                      size="md"
                      srLabel={t(`${NS}.tierRankSr`, { rank })}
                    />
                  ) : null}
                  <span className="ev-tier__name" lang={dataLang}>
                    {tag.catalogTagLabel}
                  </span>
                </span>
              );
            })}
          </span>
        ) : null}
        {verdict ? (
          <span className="catalog-hero__verdict" data-key={`${FIELD_PREFIX}layerVerdict`}>
            <span className="catalog-hero__verdict-label">{t(`${NS}.heroVerdictLabel`)}</span>
            <Badge variant="neutral" lang={dataLang}>
              {verdict.catalogFieldValue}
            </Badge>
          </span>
        ) : null}
        {claimable ? (
          <span className="catalog-hero__verdict" data-key={`${FIELD_PREFIX}chinaClaimable`}>
            <span className="catalog-hero__verdict-label">{t(`${NS}.heroClaimLabel`)}</span>
            <Badge variant="neutral" lang={dataLang}>
              {claimable.catalogFieldValue}
            </Badge>
          </span>
        ) : null}
      </div>
      {verdictDefinition ? (
        <p className="catalog-hero__verdict-note" data-key={`${FIELD_PREFIX}layerDefinition`}>
          {/* 该值是分层判定图例（11/24 同文），加标签以免被读成本条工艺链 */}
          <span className="catalog-hero__verdict-label">{t(`${NS}.heroLayerNoteLabel`)}</span>
          <span lang={dataLang}>{verdictDefinition.catalogFieldValue}</span>
        </p>
      ) : null}
    </>
  );

  const hero = (
    <header className="catalog-hero">
      {heroImage ? (
        <div className="catalog-hero__head catalog-hero__head--plate">
          <div className="catalog-hero__main">{heroContent}</div>
          {/* 产品图是装饰性视觉锚点：名称已由 H1 给出，alt 留空避免读屏重复念一遍 */}
          <img
            className="catalog-hero__image catalog-hero__image--plate"
            src={resolveMediaUrl(heroImage)}
            alt=""
            width={320}
            height={240}
            loading="eager"
            decoding="async"
          />
        </div>
      ) : (
        /*
         * 没产品图的条目（60 条里 53 条）保持原单栏版式：正文直接落在 header 里。
         * 不能套 `catalog-hero__head` —— 它是 `display:flex` 的行容器，正文会被摊成一横排。
         */
        heroContent
      )}
    </header>
  );

  const toc = <PeptideToc items={tocItems} />;

  const relatedPanel =
    related.length > 0 ? (
      <section className="catalog-related" aria-labelledby="catalog-related-title">
        <h2 className="catalog-related__title" id="catalog-related-title">
          {t(`${NS}.relatedTitle`)}
        </h2>
        <ul className="catalog-related__list">
          {related.map((entry) => (
            <li key={entry.catalogItemId}>
              <Link className="catalog-related__link" to={localePath(`${ROUTE}/${entry.catalogItemId}`, i18n.language)}>
                <span lang={!isZh && entry.catalogItemNameEn ? undefined : 'zh-CN'}>{!isZh && entry.catalogItemNameEn ? entry.catalogItemNameEn : entry.catalogItemName}</span>
                <span className="catalog-related__code">{entry.catalogItemCode}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const footer = (
    <div className="catalog-disclaimer">
      <h2 className="catalog-disclaimer__title">{t(`${NS}.disclaimerTitle`)}</h2>
      <p className="catalog-disclaimer__body">{t(`${NS}.disclaimerBody`)}</p>
    </div>
  );

  return (
    <>
      {/* GEO：辞条详情此前完全没有 SEO 组件（无 canonical / JSON-LD）。
          <title> 由 TitleManager 负责（PageSEO 在 detail 路由上不写 title），
          这里只补 canonical + hreflang + og + 结构化数据。 */}
      <PageSEO
        path={`${ROUTE}/${code ?? ''}`}
        title={displayName}
        description={item.catalogItemSummary || t(`${NS}.subtitle`)}
        keywords={displayName}
        localized
      />
      <div className="catalog-progress" aria-hidden="true">
        <div className="catalog-progress__bar" style={{ width: `${scrollProgress}%` }} />
      </div>
      <CatalogDetailShell
      breadcrumbLabel={t(`${NS}.breadcrumbLabel`)}
      breadcrumb={breadcrumb}
      hero={hero}
      toc={toc}
      related={relatedPanel}
      footer={footer}
    >
      <PeptideChapter id={CHAPTER_IDS.overview} index={1} title={t(`${NS}.sectionOverview`)}>
        <PeptideBlockIdentity summary={item.catalogItemSummary ?? ''} fields={identityFields} contentLang={translation ? i18n.language : 'zh-CN'} />
        {orphanDisclosure ? (
          <p className="catalog-group__footnote">{orphanDisclosure}</p>
        ) : null}
      </PeptideChapter>

      <PeptideChapter id={CHAPTER_IDS.evidence} index={2} title={t(`${NS}.sectionEvidence`)}>
        <PeptideBlockActions dictionary={dictionary} code={item.catalogItemCode} />
        <PeptideBlockEvidence dictionary={dictionary} fields={group('evidence')} tier={item.catalogItemTags[0]?.catalogTagLabel} tierTone={item.catalogItemTags[0]?.catalogTagTone} sourceDesign={sourceEvidenceDesign} />
        <PeptideBlockSequences fields={group('evidence')} />
        <PeptideBlockBrochureClaim fields={group('evidence')} />
      </PeptideChapter>

      {hasClaimsChapter ? (
        <PeptideChapter id={CHAPTER_IDS.claims} index={3} title={t(`${NS}.sectionClaims`)}>
          <PeptideBlockClaims dictionary={claimsDictionary} />
          {/* 可写/禁写回答「对外能说什么」，放行规格回答「交付按什么验收」，同一章内成对出现 */}
          <CatalogFieldGroup
            title={t(`${NS}.groupQuality`)}
            fields={qualityFields}
            note={qualityRefNote}
            resolveLabel={(field) => mixedLabel(t, field)}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            id={BLOCK_IDS.quality}
            headingLevel={3}
            sectionId="quality"
            keyPrefix={FIELD_PREFIX}
            valueLang="zh-CN"
            resolveTableHead={resolveTableHead}
          />
        </PeptideChapter>
      ) : null}

      {hasProcessChapter ? (
        <PeptideChapter id={CHAPTER_IDS.process} index={4} title={t(`${NS}.sectionProcess`)}>
          <CatalogFieldGroup
            title={t(`${NS}.groupProcess`)}
            fields={processRows}
            resolveLabel={(field) => mixedLabel(t, field)}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            id={BLOCK_IDS.process}
            headingLevel={3}
            sectionId="process"
            keyPrefix={FIELD_PREFIX}
            valueLang="zh-CN"
            resolveTableHead={resolveTableHead}
            // 披露说明是免责声明，不是工艺属性，降为区块尾注
            footnote={
              hasProcessFields && confidentialityField
                ? `${mixedLabel(t, confidentialityField)}：${confidentialityField.catalogFieldValue}`
                : undefined
            }
          />
          <CatalogFieldGroup
            title={t(`${NS}.dictProcessTitle`)}
            fields={testingFields}
            resolveLabel={(field) => mixedLabel(t, field)}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            id={BLOCK_IDS.testing}
            headingLevel={3}
            sectionId="testing"
            keyPrefix={DICT_PROC_PREFIX}
            valueLang="zh-CN"
            resolveTableHead={resolveTableHead}
          />
        </PeptideChapter>
      ) : null}

      <PeptideChapter id={CHAPTER_IDS.safety} index={5} title={t(`${NS}.sectionSafety`)}>
        <CatalogFieldGroup
          title={t(`${NS}.dictComplianceTitle`)}
          fields={regulatoryFields}
          resolveLabel={(field) => mixedLabel(t, field)}
          copyLabel={copyLabel}
          copiedLabel={copiedLabel}
          id={BLOCK_IDS.regulatory}
          headingLevel={3}
          sectionId="regulatory"
          keyPrefix={FIELD_PREFIX}
          valueLang="zh-CN"
          resolveTableHead={resolveTableHead}
          // 进出口门槛值为「同上」时，在区块尾解释先行词（LP-01），不改数据值
          footnote={hasSameAsAbove ? t(`${NS}.sameAsAboveNote`) : undefined}
        />
        {/* 法规在前、安全在后：末屏落在可执行清单（过敏原／添加剂／稳定性），而不是域外规则 */}
        <CatalogFieldGroup
          title={t(`${NS}.dictSafetyTitle`)}
          fields={safetyFields}
          resolveLabel={(field) => mixedLabel(t, field)}
          copyLabel={copyLabel}
          copiedLabel={copiedLabel}
          id={BLOCK_IDS.safety}
          headingLevel={3}
          sectionId="safety"
          keyPrefix={DICT_PREFIX}
          valueLang="zh-CN"
          resolveTableHead={resolveTableHead}
        />
      </PeptideChapter>
    </CatalogDetailShell>
      {showBackTop ? (
        <button
          type="button"
          className="catalog-backtop"
          aria-label={t(`${NS}.backToTop`)}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          ↑
        </button>
      ) : null}
    </>
  );
}
