/**
 * NewsListPage — `/news`（含 `/en/news`、`/de/news`）
 *
 * 只负责挂路由形态；版式与三态在 `NewsListContent` 里（与分类/标签页共用）。
 */
import { NewsListContent } from './NewsListContent';

export default function NewsListPage() {
  return <NewsListContent mode="all" />;
}
