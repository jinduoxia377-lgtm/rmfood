/**
 * NewsCategoryPage — `/news/category/:slug`
 *
 * 分类不存在（后端 404 或 P3 分类表里没有该 code）→ 404 态。
 */
import { useParams } from 'react-router-dom';
import { NewsListContent } from './NewsListContent';

export default function NewsCategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  return <NewsListContent mode="category" slug={slug} />;
}
