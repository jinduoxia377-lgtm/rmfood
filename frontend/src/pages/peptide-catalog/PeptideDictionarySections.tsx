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
export function PeptideToc({ items }: { items: TocItem[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <nav className="catalog-toc" aria-labelledby="catalog-toc-title">
      <h2 className="catalog-toc__title" id="catalog-toc-title">
        {t(`${NS}.tocTitle`)}
      </h2>
      <ol className="catalog-toc__list">
        {items.map((item) => (
          <li key={item.id}>
            <a className="catalog-toc__link" href={`#${item.id}`}>
              {item.title}
            </a>
            {item.children && item.children.length > 0 ? (
              <ol className="catalog-toc__sublist">
                {item.children.map((child) => (
                  <li key={child.id}>
                    <a className="catalog-toc__link catalog-toc__link--sub" href={`#${child.id}`}>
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
export function PeptideBlockIdentity({ summary, fields }: IdentityProps) {
  const { t } = useTranslation();
  if (!summary && fields.length === 0) return null;
  return (
    <PeptideBlock id="block-identity" section="identity" title={t(`${NS}.blockIdentityTitle`)}>
      {summary ? (
        <p className="catalog-dict__lead" lang="zh-CN" data-key="summary">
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
          valueLang="zh-CN"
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
                  <td>{row.stage ? <span className="catalog-dict__stage" lang="zh-CN">{row.stage}</span> : '—'}</td>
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
export function PeptideBlockEvidence({ dictionary, fields }: OverviewProps & { fields: CatalogField[] }) {
  const { t } = useTranslation();
  const design = pickFields(fields, ['evidenceDesign']);
  if (!dictionary.evidenceQuality && design.length === 0) return null;
  return (
    <PeptideBlock id="block-evidence" section="evidence" title={t(`${NS}.dictEvidenceTitle`)}>
      {design.length > 0 ? (
        <CatalogFieldGroup
          fields={design}
          resolveLabel={(field) => fieldLabel(t, field)}
          copyLabel={t(`${NS}.copyLabel`)}
          copiedLabel={t(`${NS}.copiedLabel`)}
          keyPrefix={FIELD_PREFIX}
          valueLang="zh-CN"
          bare
        />
      ) : null}
      {dictionary.evidenceQuality ? (
        <p className="catalog-dict__body" lang="zh-CN" data-key={`${DICT_PREFIX}evidenceQuality`}>
          {dictionary.evidenceQuality}
        </p>
      ) : null}
    </PeptideBlock>
  );
}

/** 区块 3b：文献确证序列表（仅文献级条目有此字段） */
export function PeptideBlockSequences({ fields }: { fields: CatalogField[] }) {
  const { t } = useTranslation();
  const tables = pickFields(fields, ['sequenceTable']);
  if (tables.length === 0) return null;
  // 标题取字段自带标签（文献级为「文献确证序列（N 条）」、计算生成层为「计算生成序列（N 条）」），
  // 避免把未验证数据套上「文献确证」的说法。
  const title = tables[0].catalogFieldLabel ?? t(`${NS}.seqTableTitle`);
  return (
    <PeptideBlock id="block-sequences" section="evidence" title={title}>
      <CatalogFieldGroup
        fields={tables}
        resolveLabel={(field) => fieldLabel(t, field)}
        copyLabel={t(`${NS}.copyLabel`)}
        copiedLabel={t(`${NS}.copiedLabel`)}
        keyPrefix={FIELD_PREFIX}
        valueLang="zh-CN"
        bare
      />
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
        <>
          <p className="catalog-dict__label catalog-dict__label--ok">
            {t(`${NS}.dictClaimWritable`)}
          </p>
          <ul className="catalog-dict__list" data-key={`${DICT_PREFIX}claimWritable`}>
            {writable.map((text, index) => (
              <li key={`w-${index}`} lang="zh-CN">
                {text}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {forbidden.length > 0 ? (
        <>
          <p className="catalog-dict__label catalog-dict__label--warn">
            {t(`${NS}.dictClaimForbidden`)}
          </p>
          <ul className="catalog-dict__list catalog-dict__list--warn" data-key={`${DICT_PREFIX}claimForbidden`}>
            {forbidden.map((text, index) => (
              <li key={`f-${index}`} lang="zh-CN">
                {text}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </PeptideBlock>
  );
}

