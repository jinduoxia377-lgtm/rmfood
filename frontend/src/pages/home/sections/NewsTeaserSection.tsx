/**
 * NewsTeaserSection — 首页「最新动态」（v1.1）
 *
 * 背景：02-frontend.md §4.5 原判「首页露出不做」，理由是首页是构建期静态快照
 * （scripts/home-snapshot.mjs），塞异步区块会造成「预渲染空态」。v1.1 的解法是
 * 把两件事拆开：
 *   1. 预渲染 HTML 里由快照脚本写入**真实存在**的标题 / 导语 / 「查看全部」链接
 *      （不含卡片，绝不编造新闻）；
 *   2. 卡片在运行时由 useLatestNews 拉取真实数据后填入，并用固定高度的骨架卡
 *      占位，数据到达时布局不跳动（CLS ≈ 0）。
 *
 * 纪律：
 *   - 拿不到数据 → 渲染中性空状态，不渲染任何编造卡片；
 *   - 图片走 NewsCover（加载失败静默降级，换图自动重试），与公开列表页同一套行为；
 *   - 所有可见文案走 i18n，日期用 Intl 按语言格式化。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, Newspaper } from 'lucide-react';
import { localePrefix } from '@/i18n/localePrefixes';
import { NewsCover } from '@/pages/news/components/NewsCover';
import { formatNewsDate, newsDateAttribute } from '@/pages/news/newsI18n';
import { SectionShell } from './SectionShell';
import { HOME_NEWS_LIMIT, useLatestNews } from '../useLatestNews';
import './news-teaser.css';

export function NewsTeaserSection() {
  const { t, i18n } = useTranslation();
  const { items, status } = useLatestNews(i18n.language);
  const prefix = localePrefix(i18n.language);
  const listHref = `${prefix}/news`;
  const hasRows = status === 'live' && items.length > 0;

  return (
    <SectionShell
      prefix="hp-nw"
      baseClass="hp-news"
      sectionId="hp-news"
      eyebrow={t('pages.home.news.eyebrow')}
      title={t('pages.home.news.title')}
      lead={t('pages.home.news.lead')}
    >
      {/* 骨架 / 真实卡片 / 空状态三选一，三者高度接近，避免数据到达时整页跳动 */}
      {hasRows ? (
        <ul className="hp-news-grid">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`${prefix}/news/${item.slug}`} className="hp-news-card hp-card">
                {item.coverImage ? (
                  <NewsCover
                    src={item.coverImage}
                    alt={item.coverImageAlt ?? ''}
                    className="hp-news-cover"
                  />
                ) : (
                  /* 无封面时留同高色带：否则两张卡一张有图一张没图，网格看着是歪的 */
                  <div className="hp-news-cover hp-news-cover--empty" aria-hidden="true" />
                )}
                <div className="hp-news-body">
                  {item.category ? (
                    <span className="hp-news-cat">{item.category.name}</span>
                  ) : null}
                  <h3 className="hp-news-title">{item.title}</h3>
                  {item.summary ? <p className="hp-news-summary">{item.summary}</p> : null}
                  <p className="hp-news-meta">
                    <time dateTime={newsDateAttribute(item.publishedAt)}>
                      {formatNewsDate(item.publishedAt, i18n.language)}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span>{t('pages.home.news.readingMinutes', { count: item.readingMinutes })}</span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : status === 'loading' ? (
        <ul className="hp-news-grid" aria-hidden="true">
          {Array.from({ length: HOME_NEWS_LIMIT }, (_, index) => (
            <li key={index} className="hp-news-card hp-news-skeleton" />
          ))}
        </ul>
      ) : (
        <div className="hp-news-empty" role="status">
          <Newspaper size={26} aria-hidden="true" />
          <p>{t('pages.home.news.empty')}</p>
        </div>
      )}

      <div className="hp-news-more">
        <Link to={listHref} className="hp-news-more-link">
          {t('pages.home.news.viewAll')}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </SectionShell>
  );
}
