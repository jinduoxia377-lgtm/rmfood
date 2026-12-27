/**
 * PeptideDictionarySections — 多肽详情页的章节 / 区块 / 目录
 *
 * 版式参考 GL Biochem「肽合成辞典」条目，结构按《食源活性多肽详情页·信息架构与去重规范 v1》
 * （docs/design/peptide-dictionary-ia-spec-v1.md）落地：
 *   5 个 h2 章节（本篇要点 / 作用与证据 / 可标边界 / 工艺与质量 / 安全与法规）
 *   + 10 个 h3 区块，每个数据键只归属一个区块。
 *
 * 去重靠「不渲染」而非删数据：claimDetail、evidenceRaw、claimBoundary、allergenLabel、
 * materialCategory、regulatoryFeasibility、marker 与词典 claimRedline 一律由页面层抑制，
 * 数据仍留在 peptide-catalog.json 供校验与后续复用。
 *
 * 每个区块写 data-section（稳定英文名）与 data-key（单键单归属），
 * 供 detailSectionOwnership 门禁断言「同一键不得在两个区块出现」。
 */
import EvidenceTierGauge from '@/components/catalog/EvidenceTierGauge';
import { evidenceTierRank } from '@/pages/peptide-catalog/evidenceTier';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import CatalogFieldGroup from '@/components/catalog/CatalogFieldGroup';
import type {
  CatalogDictionaryAction,
  CatalogField,
  CatalogItemDictionary,
} from '@/types/catalog';
import { DICT_PREFIX, FIELD_PREFIX, fieldLabel, pickFields, splitClaims } from './peptideDictionaryLabels';
import { EXTERNAL_ACTION_INDEXES } from './peptideCurationNotes';

const NS = 'pages.peptideCatalog';

interface ChapterProps {
  id: string;
  index: number;
  title: string;
  children: ReactNode;
}

/** 章节容器：h2 + 序号 + 锚点 */
export function PeptideChapter({ id, index, title, children }: ChapterProps) {
  return (
    <section className="catalog-chapter" id={id} aria-labelledby={`${id}-title`}>
      <h2 className="catalog-chapter__title" id={`${id}-title`}>
        <span className="catalog-chapter__index" aria-hidden="true">
          {String(index).padStart(2, '0')}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

interface TocItem {
  id: string;
  title: string;
  /** 二级条目（章节下的区块），用于两级目录 */
  children?: { id: string; title: string }[];
}

/** 页内目录：桌面在右栏，移动端排在关键事实卡之后、正文之前 */
const STAGE_TONE: Record<string, string> = {
  '仅临床前研究': 'preclinical',
  '临床证据有限': 'limited',
  '有临床试验支持': 'rct',
  '临床已证实': 'verified',
};

const CIRCLED_INDEX = /^\s*[①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳]\s*/;
const stripCircled = (text: string) => text.replace(CIRCLED_INDEX, '');

const CHAPTER_INDEX: Record<string, string> = {
  'chapter-overview': '01',
  'chapter-evidence': '02',
  'chapter-claims': '03',
  'chapter-process': '04',
  'chapter-safety': '05',
};

export function PeptideToc({ items }: { items: TocItem[] }) {
  const { t } = useTranslation();
  const [activeId, setActiveId] = useState('');
  const idsKey = items
    .flatMap((item) => [item.id, ...(item.children ?? []).map((child) => child.id)])
    .join('|');
  useEffect(() => {
    const ids = idsKey ? idsKey.split('|') : [];
    const onScroll = () => {
      let current = ids[0] ?? '';
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 120) current = id;
      }
      setActiveId(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [idsKey]);
  if (items.length === 0) return null;
  return (
    <nav className="catalog-toc" aria-labelledby="catalog-toc-title">
      <h2 className="catalog-toc__title" id="catalog-toc-title">
        {t(`${NS}.tocTitle`)}
      </h2>
      <ol className="catalog-toc__list">
        {items.map((item) => (
          <li key={item.id} className="catalog-toc__item">
            <a
              className="catalog-toc__link catalog-toc__link--chapter"
              href={`#${item.id}`}
              aria-current={activeId === item.id ? 'location' : undefined}
            >
              <span className="catalog-toc__index" aria-hidden="true">
                {CHAPTER_INDEX[item.id] ?? ''}
              </span>
              <span className="catalog-toc__label">{item.title}</span>
            </a>
            {item.children && item.children.length > 0 ? (
              <ol className="catalog-toc__sublist">
                {item.children.map((child) => (
                  <li key={child.id}>
                    <a
                      className="catalog-toc__link catalog-toc__link--sub"
                      href={`#${child.id}`}
                      aria-current={activeId === child.id ? 'location' : undefined}
                    >
                      {child.title}
                    </a>
                  </li>
                ))}
              </ol>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

interface BlockProps {
  id: string;
  section: string;
  title: string;
  children: ReactNode;
}

/** 区块容器：h3 + 锚点 + data-section（与章节 h2 拉开一级，解决「十几个同级标题」） */
function PeptideBlock({ id, section, title, children }: BlockProps) {
  return (
    <section
      className="catalog-group catalog-block"
      id={id}
      aria-labelledby={`${id}-title`}
      data-section={section}
    >
      <h3 className="catalog-group__title catalog-block__title" id={`${id}-title`}>
        {title}
      </h3>
      {children}
    </section>
  );
}

interface IdentityProps {
  /** 辞条摘要（数据层 catalogItemSummary，原文）：简介的导语段 */
  summary: string;
  /** 身份要素字段（原料来源 / 代表序列 / 分子量 / 中国类别），白名单由页面决定 */
  fields: CatalogField[];
}

/**
 * 区块 1：简介（导语段 + 身份要素表）
 *
 * 取代原「要点与判断」。原区块渲染 dict.definition——那是编者视角的裁决句
 * （"注册主体都不在莱茵手上"这类内部口吻），既不是"介绍"，也读不出"这是什么"。
 * 简介只回答四个问题：从哪来、由什么组成、多大、在中国算什么。
 * 导语段用辞条摘要原文，身份要素用 fact 组字段原文，一个字不改。
 */
export function PeptideBlockIdentity({ summary, fields, contentLang = 'zh-CN' }: IdentityProps & { contentLang?: string }) {
  const { t } = useTranslation();
  if (!summary && fields.length === 0) return null;
  return (
    <PeptideBlock id="block-identity" section="identity" title={t(`${NS}.blockIdentityTitle`)}>
      {summary ? (
        <p className="catalog-dict__lead" lang={contentLang} data-key="summary">
          {summary}
        </p>
      ) : null}
      {fields.length > 0 ? (
        <CatalogFieldGroup
          fields={fields}
          resolveLabel={(field) => fieldLabel(t, field)}
          copyLabel={t(`${NS}.copyLabel`)}
          copiedLabel={t(`${NS}.copiedLabel`)}
          keyPrefix={FIELD_PREFIX}
          valueLang={contentLang}
          bare
        />
      ) : null}
    </PeptideBlock>
  );
}

interface OverviewProps {
  dictionary: CatalogItemDictionary;
}

/** 区块 2：主要作用与证据等级（作用｜已知内容｜阶段） */
export function PeptideBlockActions({ dictionary, code }: OverviewProps & { code?: string }) {
  const { t } = useTranslation();
  const actions: CatalogDictionaryAction[] = dictionary.actions ?? [];
  const externalIndexes = code ? EXTERNAL_ACTION_INDEXES[code] ?? [] : [];
  if (actions.length === 0) return null;
  return (
    <PeptideBlock id="block-actions" section="actions" title={t(`${NS}.dictActionsTitle`)}>
      <p className="catalog-dict__hint">{t(`${NS}.dictActionsHint`)}</p>
      <div className="catalog-dict__scroll" data-key={`${DICT_PREFIX}actions`}>
        <table className="catalog-dict__table">
          <caption className="sr-only">{t(`${NS}.dictActionsTitle`)}</caption>
          <thead>
            <tr>
              <th scope="col">{t(`${NS}.dictActionHeadAction`)}</th>
              <th scope="col">{t(`${NS}.dictActionHeadDetail`)}</th>
              <th scope="col">{t(`${NS}.dictActionHeadStage`)}</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((row, index) => {
              const isExternal = externalIndexes.includes(index);
              return (
                <tr key={`${row.action}-${index}`} data-scope={isExternal ? 'external' : 'self'}>
                  <th scope="row" lang="zh-CN">
                    {isExternal ? (
                      <span className="catalog-dict__scope">{t(`${NS}.dictActionExternalTag`)}</span>
                    ) : null}
                    {row.action}
                  </th>
                  <td lang="zh-CN">{row.detail}</td>
                  <td>
                    {row.stage ? (
                      <span
                        className="catalog-dict__stage"
                        data-tone={STAGE_TONE[row.stage] ?? 'preclinical'}
                        lang="zh-CN"
                      >
                        {row.stage}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {externalIndexes.length > 0 ? (
        <p className="catalog-dict__hint">{t(`${NS}.dictActionExternalNote`)}</p>
      ) : null}
    </PeptideBlock>
  );
}

/** 区块 3：人体证据评述（试验与效应量 + 证据质量判断） */
export function PeptideBlockEvidence({
  dictionary,
  fields,
  tier,
  tierTone,
  sourceDesign,
}: OverviewProps & {
  fields: CatalogField[];
  tier?: string;
  tierTone?: string;
  /** 中文源文本的 evidenceDesign：零试验标签的判定依据（语言无关） */
  sourceDesign?: string;
}) {
  const tierRank = evidenceTierRank(tierTone);
  const { t } = useTranslation();
  const design = pickFields(fields, ['evidenceDesign']);
  if (!dictionary.evidenceQuality && design.length === 0) return null;
  const designText = design[0]?.catalogFieldValue ?? '';
  const qualitySentences = (dictionary.evidenceQuality ?? '')
    .match(/[^。]+。?/g)
    ?.map((sentence) => sentence.trim().replace(/^[；;]\s*/, ''))
    .filter(Boolean) ?? [];
  // 零试验标签的判定：依据**中文源**，与显示语言无关。
  //
  // 为什么不能按显示文本判：画册层条目的英德译文含
  // "no human RCT records were found"，而中文源里没有这句；若给正则
  // 补上英德匹配，实测 16 条会出现「同一辞条在 zh 不显示、在 en/de 显示」
  // 的跨语言不一致（zh=19 / en=34 / de=35），比原缺陷更糟。
  //
  // 另需排除「数据库未收录」被误读成「没有试验」：LP-07 记录
  // 「72 人 12 周双盲」并注明数据来自日本国内期刊、未入 PubMed，
  // 检索句「Europe PMC / PubMed / ClinicalTrials.gov 未检索到该品类肽的
  // 人体试验」说的是收录情况。只看零证据表述就会给「有临床试验支持」
  // 的条目挂上「人体试验 0 项」，两句互相打脸。故须同时要求无人试验人数。
  const judgeText = sourceDesign ?? designText;
  const zeroTrialPhrase = /无人体试验|没有找到.{0,12}人体|未检索到.{0,20}人体/.test(judgeText);
  const positiveTrial = /(\d+\s*人[^。；]{0,30}(双盲|单盲|开放|随机|多中心|对照|试验))|((双盲|单盲|多中心|随机对照)[^。；]{0,20}\d+\s*人)/.test(judgeText);
  const zeroTrials = zeroTrialPhrase && !positiveTrial;
  return (
    <PeptideBlock id="block-evidence" section="evidence" title={t(`${NS}.dictEvidenceTitle`)}>
      {tier || zeroTrials ? (
        <div className="catalog-evidence__status">
          {tier ? (
            <span
              className="ev-tier catalog-evidence__chip catalog-evidence__chip--tier"
              data-tier-rank={tierRank ?? undefined}
            >
              {tierRank ? <EvidenceTierGauge rank={tierRank} size="sm" /> : null}
              <span className="ev-tier__name">{tier}</span>
            </span>
          ) : null}
          {zeroTrials ? (
            <span className="catalog-evidence__chip catalog-evidence__chip--zero">
              {t(`${NS}.evidenceZeroTrials`)}
            </span>
          ) : null}
        </div>
      ) : null}
      {design.length > 0 ? (
        <div className="catalog-evidence__design">
        <CatalogFieldGroup
          fields={design}
          resolveLabel={(field) => fieldLabel(t, field)}
          copyLabel={t(`${NS}.copyLabel`)}
          copiedLabel={t(`${NS}.copiedLabel`)}
          keyPrefix={FIELD_PREFIX}
          valueLang="zh-CN"
          bare
        />
        </div>
      ) : null}
      {dictionary.evidenceQuality ? (
        <div className="catalog-evidence__quality">
          <div className="catalog-evidence__quality-body" data-key={`${DICT_PREFIX}evidenceQuality`}>
            {qualitySentences.map((sentence, index) => (
              <p key={index} className="catalog-dict__body" lang="zh-CN">
                {sentence}
              </p>
            ))}
          </div>
        </div>
      ) : null}
    </PeptideBlock>
  );
}

/** 区块 3b：文献确证序列表（仅文献级条目有此字段） */
export function PeptideBlockSequences({ fields }: { fields: CatalogField[] }) {
  const { t, i18n } = useTranslation();
  const tables = pickFields(fields, ['sequenceTable']);
  if (tables.length === 0) return null;
  // 标题取字段自带标签（文献级为「文献确证序列（N 条）」、计算生成层为「计算生成序列（N 条）」），
  // 避免把未验证数据套上「文献确证」的说法。
  const rawLabel = tables[0].catalogFieldLabel ?? '';
  const isZhTable = i18n.language.toLowerCase().startsWith('zh');
  const countMatch = rawLabel.match(/（(\d+)\s*条）/);
  const title = isZhTable
    ? rawLabel || t(`${NS}.seqTableTitle`)
    : `${t(`${NS}.seqTableTitle`)}${countMatch ? ` (${countMatch[1]})` : ''}`;
  const resolveTableHead = (field: CatalogField): string[] | undefined => {
    const heads = t(`${NS}.tableHeads.${field.catalogFieldKey}`, { returnObjects: true });
    return Array.isArray(heads) && heads.every((head) => typeof head === 'string')
      ? (heads as string[])
      : undefined;
  };
  return (
    <PeptideBlock id="block-sequences" section="evidence" title={title}>
      <div className="catalog-seqtable">
      <CatalogFieldGroup
        fields={tables}
        resolveLabel={(field) => fieldLabel(t, field)}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
        keyPrefix={FIELD_PREFIX}
        valueLang="zh-CN"
        bare
        resolveTableHead={resolveTableHead}
      />
      </div>
    </PeptideBlock>
  );
}

/**
 * 区块 3c：企业画册宣称表（仅画册级条目 LP-61～LP-74 有此字段）
 *
 * 画册只给了「产品功效 / 产品特点 / 功效研究 / 建议剂量」四项宣传语，
 * 没有序列、分子量、文献出处与规格。这里逐字转录并保留脱敏标记，
 * 标题沿用数据层标签（带「涉疾病表述已脱敏」提示），非中文页用 i18n 标签。
 */
export function PeptideBlockBrochureClaim({ fields }: { fields: CatalogField[] }) {
  const { t, i18n } = useTranslation();
  const tables = pickFields(fields, ['brochureClaim']);
  if (tables.length === 0) return null;
  const field = tables[0];
  if ((field.catalogFieldTable?.catalogFieldTableRows.length ?? 0) === 0) return null;

  const isZh = i18n.language.toLowerCase().startsWith('zh');
  // 中文页用数据层标签原文（含「4 项；涉疾病表述已脱敏」），非中文页用语言包标签
  const title = isZh ? (field.catalogFieldLabel ?? t(`${NS}.fields.brochureClaim`)) : t(`${NS}.fields.brochureClaim`);
  const resolveTableHead = (target: CatalogField): string[] | undefined => {
    const heads = t(`${NS}.tableHeads.${target.catalogFieldKey}`, { returnObjects: true });
    return Array.isArray(heads) && heads.every((head) => typeof head === 'string')
      ? (heads as string[])
      : undefined;
  };
  return (
    <PeptideBlock id="block-brochure" section="evidence" title={title}>
      <div className="catalog-seqtable">
        <CatalogFieldGroup
          fields={tables}
          resolveLabel={(target) => fieldLabel(t, target)}
          copyLabel={t(`${NS}.copyLabel`)}
          copiedLabel={t(`${NS}.copiedLabel`)}
          keyPrefix={FIELD_PREFIX}
          valueLang="zh-CN"
          bare
          resolveTableHead={resolveTableHead}
        />
      </div>
    </PeptideBlock>
  );
}

/** 区块 4：可写与禁写 */
export function PeptideBlockClaims({ dictionary }: OverviewProps) {
  const { t } = useTranslation();
  const writable = splitClaims(dictionary.claimWritable ?? []);
  const forbidden = splitClaims(dictionary.claimForbidden ?? []);
  if (writable.length === 0 && forbidden.length === 0) return null;
  return (
    <PeptideBlock id="block-claims" section="claims" title={t(`${NS}.dictClaimTitle`)}>
      {writable.length > 0 ? (
        <div className="catalog-claim-panel catalog-claim-panel--ok">
          <p className="catalog-dict__label catalog-dict__label--ok">
            {t(`${NS}.dictClaimWritable`)}
          </p>
          <ol className="catalog-dict__list" data-key={`${DICT_PREFIX}claimWritable`}>
            {writable.map((text, index) => (
              <li key={`w-${index}`} lang="zh-CN">
                {stripCircled(text)}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {forbidden.length > 0 ? (
        <div className="catalog-claim-panel catalog-claim-panel--warn">
          <p className="catalog-dict__label catalog-dict__label--warn">
            {t(`${NS}.dictClaimForbidden`)}
          </p>
          <ol className="catalog-dict__list" data-key={`${DICT_PREFIX}claimForbidden`}>
            {forbidden.map((text, index) => (
              <li key={`f-${index}`} lang="zh-CN">
                {stripCircled(text)}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </PeptideBlock>
  );
}

