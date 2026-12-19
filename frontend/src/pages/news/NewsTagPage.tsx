/**
 * NewsTagPage — `/news/t/:tag`
 *
 * 标签不存在（P4 标签表里没有该 slug）→ 404 态。
 */
import { useParams } from 'react-router-dom';
import { NewsListContent } from './NewsListContent';

export default function NewsTagPage() {
  const { tag } = useParams<{ tag: string }>();
  return <NewsListContent mode="tag" slug={tag} />;
}
