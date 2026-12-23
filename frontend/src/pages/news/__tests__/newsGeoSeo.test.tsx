/**
 * 新闻公开侧 GEO 升级单测
 *
 * 覆盖三块最容易被静默改坏的契约：
 *  1. 文章 JSON-LD：FAQPage 追加、NewsArticle 的 GEO 字段、面包屑末项 = canonical
 *  2. hreflang：按 availableLocales + canonicalSlug 生成，缺译文不输出，x-default 指中文
 *  3. GEO 展示块：空内容不渲染、非 http(s) 来源被过滤、文本原样展示
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { NewsDetail } from '@/api/news';
import { buildArticleGraph, buildHreflangEntries } from '@/pages/news/NewsSEO';
import {
  NewsFaq,
  NewsGeoSummary,
  NewsSources,
} from '@/pages/news/components/NewsGeoBlocks';

afterEach(() => {
  cleanup();
});

function makeDetail(overrides: Partial<NewsDetail> = {}): NewsDetail {
  return {
    id: 1,
    slug: 'rhein-annual-summit-2027',
    title: '莱茵分子发布食源肽平台 2.1',
    summary: '本次更新聚焦配方稳定性与批次一致性。',
    coverImage: null,
    coverImageAlt: null,
    category: { code: 'company', name: '公司动态' },
    tags: ['peptide'],
    author: { id: 1, name: '编辑部', avatar: null },
    publishedAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    readingMinutes: 6,
    views: 1280,
    pinned: false,
    contentLocale: 'zh-CN',
    availableLocales: ['zh-CN'],
    body: '## 平台概览\n\n正文第一段。',
    ogImage: null,
    seo: { title: null, description: null, keywords: [] },
    translations: {},
    related: [],
    ...overrides,
  };
}

type JsonLdNode = Record<string, unknown>;

function graphNodes(graph: unknown): JsonLdNode[] {
  const nodes = (graph as { '@graph'?: unknown })['@graph'];
  return Array.isArray(nodes) ? (nodes as JsonLdNode[]) : [];
}

function findNode(nodes: JsonLdNode[], type: string): JsonLdNode | undefined {
  return nodes.find((node) => node['@type'] === type);
}

/* ── buildArticleGraph ─────────────────────────────────────────── */

describe('buildArticleGraph', () => {
  const canonical = 'https://rmfood.cn/news/rhein-annual-summit-2027';
  const article = makeDetail({
    tags: ['peptide', 'summit'],
    seo: { title: 'SEO 标题', description: 'SEO 描述', keywords: ['食源肽', '研发'] },
    geo: {
      answer: '莱茵分子在 2027 年峰会发布了新的食源肽平台。',
      takeaways: ['要点一', '  '],
      faq: [
        { question: '峰会何时举行？', answer: '2027 年 3 月。' },
        { question: '   ', answer: '无效问题应被忽略' },
      ],
      citations: [
        { title: '来源一', url: 'https://example.com/source', publisher: 'Example' },
        { title: '非法链接', url: 'javascript:alert(1)' },
      ],
      entities: ['莱茵分子', '食源肽'],
    },
  });

  const graph = buildArticleGraph({
    article,
    canonical,
    siteName: '莱茵分子',
    lang: 'zh-CN',
    breadcrumbs: [
      { name: '首页', path: '/' },
      { name: '莱茵新闻', path: '/news' },
      { name: article.title, path: '' },
    ],
  });
  const nodes = graphNodes(graph);

  it('NewsArticle 带 abstract / about / mentions / citation / speakable', () => {
    const newsArticle = findNode(nodes, 'NewsArticle');
    expect(newsArticle).toBeTruthy();

    expect(newsArticle?.abstract).toBe('莱茵分子在 2027 年峰会发布了新的食源肽平台。');
    expect(newsArticle?.about).toEqual([
      { '@type': 'Thing', name: '莱茵分子' },
      { '@type': 'Thing', name: '食源肽' },
    ]);
    expect(newsArticle?.mentions).toEqual(newsArticle?.about);
    expect(newsArticle?.citation).toEqual(['https://example.com/source']);
    expect(newsArticle?.speakable).toEqual({
      '@type': 'SpeakableSpecification',
      cssSelector: ['.news-geo__answer', '.news-faq'],
    });
    expect(newsArticle?.isAccessibleForFree).toBe(true);
    expect(newsArticle?.keywords).toContain('食源肽');
    expect(newsArticle?.keywords).toContain('peptide');
  });

  it('BreadcrumbList 最后一项的 item 必须是 canonical 文章 URL', () => {
    const breadcrumb = findNode(nodes, 'BreadcrumbList');
    const items = breadcrumb?.itemListElement as JsonLdNode[];
    expect(items).toHaveLength(3);
    expect(items[0].item).toBe('https://rmfood.cn/');
    expect(items[1].item).toBe('https://rmfood.cn/news');
    expect(items[items.length - 1].item).toBe(canonical);
  });

  it('有有效 FAQ 时追加 FAQPage（无效项被忽略）', () => {
    const faqPage = findNode(nodes, 'FAQPage');
    expect(faqPage).toBeTruthy();
    expect(faqPage?.['@id']).toBe(`${canonical}#faq`);

    const mainEntity = faqPage?.mainEntity as JsonLdNode[];
    expect(mainEntity).toHaveLength(1);
    expect(mainEntity[0]).toEqual({
      '@type': 'Question',
      name: '峰会何时举行？',
      acceptedAnswer: { '@type': 'Answer', text: '2027 年 3 月。' },
    });
  });

  it('无 geo / 空 FAQ 时不出 FAQPage，也不塞空字段', () => {
    const emptyGraph = buildArticleGraph({
      article: makeDetail({ geo: {} }),
      canonical,
      siteName: '莱茵分子',
      lang: 'zh-CN',
    });
    const emptyNodes = graphNodes(emptyGraph);
    const newsArticle = findNode(emptyNodes, 'NewsArticle');

    expect(findNode(emptyNodes, 'FAQPage')).toBeUndefined();
    expect(newsArticle?.abstract).toBeUndefined();
    expect(newsArticle?.about).toBeUndefined();
    expect(newsArticle?.citation).toBeUndefined();
    // 没有面包屑入参时也退化为「文章自身」一条，末项仍是 canonical
    const breadcrumb = findNode(emptyNodes, 'BreadcrumbList');
    const items = breadcrumb?.itemListElement as JsonLdNode[];
    expect(items).toHaveLength(1);
    expect(items[0].item).toBe(canonical);
  });
});

/* ── buildHreflangEntries ──────────────────────────────────────── */

describe('buildHreflangEntries', () => {
  const base = {
    kind: 'article' as const,
    path: '/news/rhein-annual-summit-2027-en',
    lang: 'en-US',
  };

  it('按 availableLocales 生成，中文取 canonicalSlug，x-default 指中文', () => {
    const article = makeDetail({
      slug: 'rhein-annual-summit-2027-en',
      canonicalSlug: 'rhein-annual-summit-2027',
      availableLocales: ['zh-CN', 'en-US', 'de-DE'],
      translations: {
        'zh-CN': { slug: 'rhein-annual-summit-2027', title: '中文标题' },
        'de-DE': { slug: 'rhein-jahresgipfel-2027', title: 'Deutscher Titel' },
      },
    });

    expect(buildHreflangEntries({ ...base, article })).toEqual([
      { lang: 'zh-CN', href: 'https://rmfood.cn/news/rhein-annual-summit-2027' },
      { lang: 'en', href: 'https://rmfood.cn/en/news/rhein-annual-summit-2027-en' },
      { lang: 'de', href: 'https://rmfood.cn/de/news/rhein-jahresgipfel-2027' },
      { lang: 'x-default', href: 'https://rmfood.cn/news/rhein-annual-summit-2027' },
    ]);
  });

  it('缺少译文 / canonicalSlug 时跳过该语言，不撒谎', () => {
    const article = makeDetail({
      slug: 'rhein-annual-summit-2027-en',
      canonicalSlug: null,
      availableLocales: ['zh-CN', 'en-US', 'de-DE'],
      translations: {},
    });

    const entries = buildHreflangEntries({ ...base, article });

    expect(entries).toEqual([
      { lang: 'en', href: 'https://rmfood.cn/en/news/rhein-annual-summit-2027-en' },
      { lang: 'x-default', href: 'https://rmfood.cn/en/news/rhein-annual-summit-2027-en' },
    ]);
    expect(entries.some((entry) => entry.lang === 'zh-CN')).toBe(false);
    expect(entries.some((entry) => entry.lang === 'de')).toBe(false);
  });

  it('当前语言是中文时用 article.slug，不用 canonicalSlug', () => {
    const article = makeDetail({
      slug: 'zh-current-slug',
      canonicalSlug: 'should-not-be-used',
      availableLocales: ['zh-CN', 'en-US'],
      translations: {
        'en-US': { slug: 'en-slug', title: 'English title' },
      },
    });

    expect(
      buildHreflangEntries({
        kind: 'article',
        path: '/news/zh-current-slug',
        lang: 'zh-CN',
        article,
      }),
    ).toEqual([
      { lang: 'zh-CN', href: 'https://rmfood.cn/news/zh-current-slug' },
      { lang: 'en', href: 'https://rmfood.cn/en/news/en-slug' },
      { lang: 'x-default', href: 'https://rmfood.cn/news/zh-current-slug' },
    ]);
  });

  it('availableLocales 缺失时退化为 zh-CN + translations 的 key', () => {
    const article = makeDetail({
      slug: 'zh-current-slug',
      canonicalSlug: 'zh-current-slug',
      availableLocales: undefined,
      translations: {
        'en-US': { slug: 'en-slug', title: 'English title' },
      },
    });

    const entries = buildHreflangEntries({
      kind: 'article',
      path: '/news/zh-current-slug',
      lang: 'zh-CN',
      article,
    });

    expect(entries.map((entry) => entry.lang)).toEqual(['zh-CN', 'en', 'x-default']);
  });
});

/* ── NewsGeoBlocks ─────────────────────────────────────────────── */

describe('NewsGeoSummary', () => {
  it('渲染 AI 摘要与关键要点', () => {
    const { container } = render(
      <NewsGeoSummary
        geo={{
          answer: '第一行\n第二行',
          takeaways: ['要点一', '要点二'],
          entities: ['莱茵分子'],
        }}
      />,
    );

    expect(screen.getByRole('complementary')).toHaveAttribute('aria-labelledby', 'news-geo-title');
    expect(screen.getByRole('heading', { level: 2, name: 'AI 摘要' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: '关键要点' })).toBeInTheDocument();

    const answer = container.querySelector('.news-geo__answer');
    expect(answer).toHaveTextContent('第一行 第二行');
    expect(answer).toHaveAttribute('data-speakable');

    expect(container.querySelectorAll('.news-geo__list li')).toHaveLength(2);
    expect(screen.getByText('要点二')).toBeInTheDocument();
  });

  it('空 geo / 全空字段返回空（不渲染空块）', () => {
    const empty = render(
      <NewsGeoSummary geo={{ answer: '   ', takeaways: ['', '  '] }} />,
    );
    expect(empty.container).toBeEmptyDOMElement();

    const missing = render(<NewsGeoSummary geo={null} />);
    expect(missing.container).toBeEmptyDOMElement();
  });
});

describe('NewsFaq', () => {
  it('只渲染有效问答，且使用详情折叠结构', () => {
    const { container } = render(
      <NewsFaq
        faq={[
          { question: '', answer: '空问题' },
          { question: '有效问题', answer: '有效回答' },
          { question: '缺答案', answer: '   ' },
        ]}
      />,
    );

    expect(screen.getByRole('heading', { level: 2, name: '常见问题' })).toBeInTheDocument();
    expect(container.querySelectorAll('details.news-faq__item')).toHaveLength(1);
    expect(screen.getByText('有效问题')).toBeInTheDocument();
    expect(screen.getByText('有效回答')).toBeInTheDocument();
    expect(screen.queryByText('空问题')).not.toBeInTheDocument();
    expect(screen.queryByText('缺答案')).not.toBeInTheDocument();
  });

  it('没有有效问答时返回空', () => {
    const { container } = render(<NewsFaq faq={[]} />);
    expect(container).toBeEmptyDOMElement();

    const missing = render(<NewsFaq faq={undefined} />);
    expect(missing.container).toBeEmptyDOMElement();
  });
});

describe('NewsSources', () => {
  it('只保留 http/https 来源，标题缺省回退为 URL，并显示 publisher', () => {
    const { container } = render(
      <NewsSources
        citations={[
          { title: '来源一', url: 'https://example.com/a', publisher: '出版社' },
          { title: '危险链接', url: 'javascript:alert(1)' },
          { title: '', url: 'http://example.com/b', publisher: null },
          { title: '相对路径', url: '/local/path' },
        ]}
      />,
    );

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);

    expect(links[0]).toHaveAttribute('href', 'https://example.com/a');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveTextContent('来源一');

    expect(links[1]).toHaveAttribute('href', 'http://example.com/b');
    expect(links[1]).toHaveTextContent('http://example.com/b');

    const publisher = container.querySelector('.news-sources__publisher');
    expect(publisher).toHaveTextContent('出版社');
    expect(container.querySelectorAll('.news-sources__publisher')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2, name: '来源与引用' })).toBeInTheDocument();
  });

  it('没有有效来源时返回空', () => {
    const { container } = render(
      <NewsSources citations={[{ title: '危险', url: 'javascript:alert(1)' }]} />,
    );
    expect(container).toBeEmptyDOMElement();

    const missing = render(<NewsSources citations={undefined} />);
    expect(missing.container).toBeEmptyDOMElement();
  });
});
