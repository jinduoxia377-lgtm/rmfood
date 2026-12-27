/**
 * NewsTeaserSection — 首页「最新动态」（v1.2：卡片 → 动态带）
 *
 * 背景：02-frontend.md §4.5 原判「首页露出不做」，理由是首页是构建期静态快照
 * （scripts/home-snapshot.mjs），塞异步区块会造成「预渲染空态」。v1.1 的解法是
 * 把两件事拆开：
 *   1. 预渲染 HTML 里由快照脚本写入**真实存在**的标题 / 导语 / 「查看全部」链接
 *      （不含卡片，绝不编造新闻）；
 *   2. 卡片在运行时由 useLatestNews 拉取真实数据后填入，并用固定高度的骨架卡
 *      占位，数据到达时布局不跳动（CLS ≈ 0）。
 *
 * v1.2 为什么从卡片改成「动态带」（2026-12）：
 *   「合」层原本是 CTA(861px) + 新闻卡片区(839px) —— 读者刚决定行动，
 *   紧接着又被一整片图文卡片打断一次，合层实测 1700px。
 *   动态带把 839 → 约 340px，只留「三条标题 + 日期 + 查看全部」，
 *   封面图与摘要回 /news 列表页看。同页的账本语言（1px 横线 + 日期左列）
 *   直接复用到这条带上，不新造一套版式。
 *
 * 纪律：
 *   - 拿不到数据 → 渲染中性空状态，不渲染任何编造卡片；
 *   - 骨架与真实行同高（CLS ≈ 0），不再用封面图占位；
 *   - 所有可见文案走 i18n，日期用 Intl 按语言格式化。
 */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, Newspaper } from 'lucide-react';
import { localePrefix } from '@/i18n/localePrefixes';
import { formatNewsDate, newsDateAttribute } from '@/pages/news/newsI18n';
import { SectionShell } from './SectionShell';
import { HOME_NEWS_LIMIT, useLatestNews } from '../useLatestNews';
import './news-teaser.css';

export function NewsTeaserSection() {
  const { t, i18n } = useTranslation();
  const { items, status, reload } = useLatestNews(i18n.language);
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
    >
      {/* 骨架 / 真实行 / 空状态三选一，三者高度接近，避免数据到达时整页跳动。
          行高由 .hp-news-band-row 的 min-block-size 固定，不靠封面图撑高。 */}
      {hasRows ? (
        <ol className="hp-news-band">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`${prefix}/news/${item.slug}`} className="hp-news-band-row">
                <time
                  className="hp-news-band-date"
                  dateTime={newsDateAttribute(item.publishedAt)}
                >
                  {formatNewsDate(item.publishedAt, i18n.language)}
                </time>
                <span className="hp-news-band-title">
                  {item.category ? (
                    <span className="hp-news-band-cat">{item.category.name}</span>
                  ) : null}
                  {item.title}
                </span>
                <span className="hp-news-band-meta">
                  {t('pages.home.news.readingMinutes', { count: item.readingMinutes })}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : status === 'loading' ? (
        <ol className="hp-news-band" aria-hidden="true">
          {Array.from({ length: HOME_NEWS_LIMIT }, (_, index) => (
            <li key={index} className="hp-news-band-row hp-news-band-row--skeleton" />
          ))}
        </ol>
      ) : status === 'error' ? (
        /* 故障态与空态分开：接口没通 ≠ 编辑部没内容。
           给一个可重试按钮，而不是让用户以为「就是没有新闻」。 */
        <div className="hp-news-empty" role="alert">
          <Newspaper size={22} aria-hidden="true" />
          <p>{t('pages.home.news.loadError')}</p>
          <button type="button" className="hp-news-retry" onClick={reload}>
            {t('pages.home.news.retry')}
          </button>
        </div>
      ) : (
        <div className="hp-news-empty" role="status">
          <Newspaper size={22} aria-hidden="true" />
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
