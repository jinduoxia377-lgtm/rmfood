/**
 * NewsState — 空态 / 错误态（04-design §4.8）
 *
 * 不用 `components/ui/Common.tsx` 的 EmptyState：那个组件内部是硬编码中文
 * 与 Tailwind 语义类，接三语要改公共组件（超出本轮范围），这里用 `news-empty` 自绘。
 *
 * 可访问性：
 *  - error 用 `role="alert"`（读屏立即播报）
 *  - empty 用 `role="status"`（等当前朗读结束后播报）
 */
import type { ReactNode } from 'react';

export type NewsStateKind = 'empty' | 'filtered' | 'error' | 'notFound' | 'gone';

export function NewsState({
  kind,
  icon,
  title,
  description,
  action,
}: {
  kind: NewsStateKind;
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const isError = kind === 'error';
  const role = isError ? 'alert' : 'status';

  return (
    <div className={`news-empty${isError ? ' news-empty--error' : ''}`} role={role}>
      {icon && (
        <span className="news-empty__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="news-empty__title">{title}</p>
      {description && <p className="news-empty__desc">{description}</p>}
      {action && <div className="news-empty__action">{action}</div>}
    </div>
  );
}
