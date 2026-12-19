/**
 * CatalogDetailShell — 详情页骨架
 *
 * 被 /peptide-dictionary/:code 与 /herb-dictionary/:id 两个详情页复用，
 * 版面对齐 GLBiochem 辞条页：面包屑 → Hero（名称/别名/标签/摘要）→
 * 主栏章节 + 右侧关键事实栏 → 页脚数据来源与免责声明。
 *
 * 组件只负责版面与语义结构，具体字段由页面按 CatalogFieldGroup 注入。
 *
 * 侧栏三槽位（facts / toc / related）是为了移动端顺序：
 * 关键事实卡必须在正文之前（读者要先看到规格再读论证），页内目录紧随其后，
 * 相似条目留在正文之后。桌面端三者在右栏纵向堆叠；≤1024px 用 display:contents
 * 把右栏拆开，靠 order 重排，从而做到「不改 DOM 顺序、不重复渲染同一段文本」。
 * 旧用法只传 sidebar 时行为与改造前完全一致（中药材详情页即如此）。
 */
import type { ReactNode } from 'react';

interface CatalogDetailShellProps {
  /** 面包屑导航的可访问名称：由页面按 i18n 注入，不在这里写死英文 */
  breadcrumbLabel: string;
  breadcrumb: ReactNode;
  hero: ReactNode;
  /** 右侧顶部：关键事实卡（移动端置顶到正文之前） */
  facts?: ReactNode;
  /** 右侧中部：页内目录 */
  toc?: ReactNode;
  /** 右侧底部：相似条目（移动端排在正文之后） */
  related?: ReactNode;
  /** 兼容旧用法：除上面三槽位之外的侧栏内容 */
  sidebar?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}

export default function CatalogDetailShell({
  breadcrumbLabel,
  breadcrumb,
  hero,
  facts,
  toc,
  related,
  sidebar,
  children,
  footer,
}: CatalogDetailShellProps) {
  const hasRail = Boolean(facts || toc || sidebar || related);

  return (
    <div className="catalog-detail">
      <nav className="catalog-detail__breadcrumb" aria-label={breadcrumbLabel}>
        {breadcrumb}
      </nav>

      {hero}

      <div className="catalog-detail__layout">
        <div className="catalog-detail__main">{children}</div>
        {hasRail ? (
          <div className="catalog-detail__rail">
            {facts ? <div className="catalog-detail__facts">{facts}</div> : null}
            {toc ? <div className="catalog-detail__toc">{toc}</div> : null}
            {sidebar ? <aside className="catalog-detail__aside">{sidebar}</aside> : null}
            {related ? <div className="catalog-detail__related">{related}</div> : null}
          </div>
        ) : null}
      </div>

      <footer className="catalog-detail__footer">{footer}</footer>
    </div>
  );
}
