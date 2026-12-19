/**
 * NewsPageHeader — 列表 / 分类 / 标签页的页头（04-design §3.2）
 *
 * 只负责版式；文案由调用方传入（分类名来自后端，标签名来自 URL）。
 * h1 用衬线 400 + 中文零字距（cjk-title.css 的唯一口径，这里用同样令牌复述）。
 */
import type { ReactNode } from 'react';

export function NewsPageHeader({
  eyebrow,
  title,
  lead,
  children,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  children?: ReactNode;
}) {
  return (
    <header className="news-page__header">
      {eyebrow && <p className="news-eyebrow">{eyebrow}</p>}
      <h1 className="news-title">{title}</h1>
      {lead && <p className="news-subtitle">{lead}</p>}
      {children}
    </header>
  );
}
