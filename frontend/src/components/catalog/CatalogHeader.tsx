/**
 * CatalogHeader — 目录页页头
 *
 * 被「食源活性多肽」与「中药材库」两个公开目录页复用（见 pages/peptide-catalog、
 * pages/herb-catalog）。纯展示组件：标题/副标题/统计/数据来源都由页面传入已翻译文案，
 * 统计值来自 CatalogDataset（多肽）或 RMCHM stats（中药材）。
 */
import type { ReactNode } from 'react';

export interface CatalogHeaderStat {
  label: string;
  value: string;
}

interface CatalogHeaderProps {
  title: string;
  subtitle: string;
  stats: CatalogHeaderStat[];
  sourceLabel: string;
  sourceValue: string;
  /**
   * 数据来源值的语言标注。来源是数据层中文原文（如多肽目录的转录出处），
   * en/de 界面下需要 `lang="zh-CN"` 让读屏正确发音；界面文案（标签）不要标。
   */
  sourceLang?: string;
  /** 额外插槽：多肽页的证据四档图例 */
  children?: ReactNode;
  /** 刊头眉题（仅 editorial 变体渲染） */
  eyebrow?: string;
  /** 数据集构成一句话（仅 editorial 变体渲染） */
  composition?: string;
  /** 移动端的一行证据口径提示（桌面由完整图例承担） */
  caveat?: string;
  /**
   * default：中药材库沿用原页头结构；
   * editorial：食源活性多肽目录的编辑式刊头（大标题 + 右侧数据条 + 署名来源）。
   */
  variant?: 'default' | 'editorial';
}

export default function CatalogHeader({
  title,
  subtitle,
  stats,
  sourceLabel,
  sourceValue,
  sourceLang,
  children,
  eyebrow,
  composition,
  caveat,
  variant = 'default',
}: CatalogHeaderProps) {
  if (variant === 'editorial') {
    return (
      <header className="catalog-header catalog-header--editorial">
        <div className="catalog-header__kicker">
          {eyebrow ? <p className="catalog-header__eyebrow">{eyebrow}</p> : null}
          {composition ? <p className="catalog-header__composition">{composition}</p> : null}
        </div>

        <div className="catalog-header__masthead">
          <div className="catalog-header__intro">
            <h1 className="catalog-header__title">{title}</h1>
            <p className="catalog-header__subtitle" title={subtitle}>
              {subtitle}
            </p>
          </div>

          <dl className="catalog-header__stats">
            {stats.map((stat) => (
              <div key={stat.label} className="catalog-header__stat">
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="catalog-header__source">
          <span className="catalog-header__source-label">{sourceLabel}</span>
          <span lang={sourceLang} title={sourceValue}>
            {sourceValue}
          </span>
        </p>

        {caveat ? <p className="catalog-header__caveat">{caveat}</p> : null}

        {children}
      </header>
    );
  }

  return (
    <header className="catalog-header">
      <h1 className="catalog-header__title">{title}</h1>
      <p className="catalog-header__subtitle">{subtitle}</p>
      <dl className="catalog-header__stats">
        {stats.map((stat) => (
          <div key={stat.label} className="catalog-header__stat">
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="catalog-header__source">
        <span className="catalog-header__source-label">{sourceLabel}</span>
        <span lang={sourceLang}>{sourceValue}</span>
      </p>
      {children}
    </header>
  );
}
