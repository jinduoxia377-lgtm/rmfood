/**
 * NewsSkeleton — 列表骨架（04-design §4.8）
 *
 * 尺寸与真实卡片一致（封面 16:9 + 标题两行 + 摘要三行），避免加载完成后 CLS。
 * 用 `aria-hidden` + 外层 `aria-busy`：读屏只播报一次「正在加载」，不逐个念占位块。
 */
export function NewsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="news-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="news-skeleton" key={index}>
          <div className="news-skeleton__cover skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w40 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--title news-skeleton__line--w100 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w100 skeleton" />
          <div className="news-skeleton__line news-skeleton__line--w70 skeleton" />
        </div>
      ))}
    </div>
  );
}
