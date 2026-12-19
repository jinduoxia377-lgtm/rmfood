/**
 * 公开新闻数据层单测（docs/news/03-backend.md §3.2 契约）
 *
 * 只测「纯函数 + fetch 边界」，不测 React Query hook 行为：
 * URL 拼接错了，页面上的每一个筛选/翻页都是错的，这是本轮最值得钉住的不变量。
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  NEWS_API_BASE,
  NEWS_PAGE_SIZE,
  NewsApiError,
  buildNewsCategoriesUrl,
  buildNewsDetailUrl,
  buildNewsListUrl,
  buildNewsTagsUrl,
  buildNewsViewUrl,
  fetchNewsDetail,
  isValidNewsSlug,
  newsKeys,
  parseNewsDate,
  toNewsLocale,
} from '@/api/news';

const parse = (url: string) => new URL(url, 'http://localhost');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('toNewsLocale — i18n 代码 → 后端公开读 locale', () => {
  it('三语按 03-backend §3.2 换算（后端只认 zh-CN / en / de）', () => {
    expect(toNewsLocale('zh-CN')).toBe('zh-CN');
    expect(toNewsLocale('en-US')).toBe('en');
    expect(toNewsLocale('de-DE')).toBe('de');
  });

  it('大小写与子标签不敏感', () => {
    expect(toNewsLocale('EN-us')).toBe('en');
    expect(toNewsLocale('de')).toBe('de');
    expect(toNewsLocale('zh-TW')).toBe('zh-CN');
  });

  it('未知/空语言回退中文，不抛错', () => {
    expect(toNewsLocale(undefined)).toBe('zh-CN');
    expect(toNewsLocale('')).toBe('zh-CN');
    expect(toNewsLocale('fr-FR')).toBe('zh-CN');
  });
});

describe('buildNewsListUrl', () => {
  it('基址是 /public/news 且首参为 locale', () => {
    const url = parse(buildNewsListUrl({ locale: 'zh-CN' }));
    expect(url.pathname).toBe(`${new URL(NEWS_API_BASE, 'http://localhost').pathname}`);
    expect(url.pathname.endsWith('/public/news')).toBe(true);
    expect(url.searchParams.get('locale')).toBe('zh-CN');
  });

  it('page 缺省或非法值统一落到 1', () => {
    expect(parse(buildNewsListUrl({ locale: 'en-US' })).searchParams.get('page')).toBe('1');
    expect(parse(buildNewsListUrl({ locale: 'en-US', page: 0 })).searchParams.get('page')).toBe('1');
    expect(parse(buildNewsListUrl({ locale: 'en-US', page: -3 })).searchParams.get('page')).toBe('1');
    expect(parse(buildNewsListUrl({ locale: 'en-US', page: 4 })).searchParams.get('page')).toBe('4');
  });

  it('page_size 缺省为 NEWS_PAGE_SIZE（12 = 桌面 2 列 × 6 行）', () => {
    expect(NEWS_PAGE_SIZE).toBe(12);
    expect(parse(buildNewsListUrl({ locale: 'zh-CN' })).searchParams.get('page_size')).toBe('12');
  });

  it('category / tag / q 只在有值时出现（空串不写进 URL，避免多余缓存键）', () => {
    const bare = parse(buildNewsListUrl({ locale: 'zh-CN' })).searchParams;
    expect(bare.has('category')).toBe(false);
    expect(bare.has('tag')).toBe(false);
    expect(bare.has('q')).toBe(false);

    const filtered = parse(
      buildNewsListUrl({ locale: 'zh-CN', category: 'company', tag: 'regulation', q: '  多肽  ' }),
    ).searchParams;
    expect(filtered.get('category')).toBe('company');
    expect(filtered.get('tag')).toBe('regulation');
    // q 两端空白必须裁掉：否则 `q=` 与 `q=%20` 是两条不同缓存
    expect(filtered.get('q')).toBe('多肽');
  });

  it('sort=latest 是默认值，不写进 URL；views 才写', () => {
    expect(parse(buildNewsListUrl({ locale: 'zh-CN', sort: 'latest' })).searchParams.has('sort')).toBe(false);
    expect(parse(buildNewsListUrl({ locale: 'zh-CN' })).searchParams.has('sort')).toBe(false);
    expect(parse(buildNewsListUrl({ locale: 'zh-CN', sort: 'views' })).searchParams.get('sort')).toBe('views');
  });

  it('语言在 URL 里也换算成后端口径', () => {
    expect(parse(buildNewsListUrl({ locale: 'de-DE' })).searchParams.get('locale')).toBe('de');
  });
});

describe('buildNewsDetailUrl / buildNewsCategoriesUrl / buildNewsTagsUrl / buildNewsViewUrl', () => {
  it('详情：/public/news/{slug}?locale', () => {
    const url = parse(buildNewsDetailUrl('rhein-peptide-2026', 'en-US'));
    expect(url.pathname.endsWith('/public/news/rhein-peptide-2026')).toBe(true);
    expect(url.searchParams.get('locale')).toBe('en');
  });

  it('详情：slug 做 encodeURIComponent（防注入路径分隔符）', () => {
    expect(buildNewsDetailUrl('a/b?c', 'zh-CN')).toContain('/a%2Fb%3Fc');
  });

  it('分类：/public/news/categories?locale', () => {
    const url = parse(buildNewsCategoriesUrl('de-DE'));
    expect(url.pathname.endsWith('/public/news/categories')).toBe(true);
    expect(url.searchParams.get('locale')).toBe('de');
  });

  it('标签：/public/news/tags?locale&limit', () => {
    const url = parse(buildNewsTagsUrl('zh-CN', 50));
    expect(url.pathname.endsWith('/public/news/tags')).toBe(true);
    expect(url.searchParams.get('limit')).toBe('50');
  });

  it('阅读量上报：POST 路径 /public/news/{slug}/view', () => {
    expect(buildNewsViewUrl('foo-bar')).toContain('/public/news/foo-bar/view');
  });
});

describe('fetchNewsDetail — 404 / 410 必须可区分（D2 裁决）', () => {
  it('410 抛 NewsApiError(status=410) 并带出 error_code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 410,
        json: async () => ({ detail: { error_code: 'ARTICLE_OFFLINE', message: 'offline' } }),
      }),
    );

    await expect(fetchNewsDetail('gone-article', 'zh-CN')).rejects.toMatchObject({
      name: 'NewsApiError',
      status: 410,
      errorCode: 'ARTICLE_OFFLINE',
    });
  });

  it('404 抛 NewsApiError(status=404)，errorCode 允许为空', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'Not Found' }),
      }),
    );

    const error = await fetchNewsDetail('missing', 'zh-CN').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NewsApiError);
    expect((error as NewsApiError).status).toBe(404);
    expect((error as NewsApiError).errorCode).toBeNull();
  });

  it('错误体不是 JSON（网关 502 HTML）时保留 HTTP status，不抛解析异常', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token <');
        },
      }),
    );

    await expect(fetchNewsDetail('x', 'zh-CN')).rejects.toMatchObject({ status: 502 });
  });

  it('成功时返回解析后的 NewsDetail', async () => {
    const payload = { id: 1, slug: 'a', title: 'T', body: '# hi', related: [], translations: {} };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => payload }),
    );

    await expect(fetchNewsDetail('a', 'en-US')).resolves.toMatchObject({ slug: 'a', title: 'T' });
  });

  it('请求带 Accept-Language（内容语言仍由 ?locale= 决定）', async () => {
    const spy = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', spy);

    await fetchNewsDetail('a', 'de-DE');
    const init = spy.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['Accept-Language']).toBe('de-DE');
  });
});

describe('isValidNewsSlug / parseNewsDate', () => {
  it('合法 slug（后端口径 ^[a-z0-9-]+$，首尾非连字符）', () => {
    expect(isValidNewsSlug('rhein-peptide-2026')).toBe(true);
    expect(isValidNewsSlug('abc')).toBe(true);
  });

  it('非法 slug 直接判 false，页面据此渲染 404 态而不发请求', () => {
    expect(isValidNewsSlug(undefined)).toBe(false);
    expect(isValidNewsSlug('')).toBe(false);
    expect(isValidNewsSlug('-abc')).toBe(false);
    expect(isValidNewsSlug('abc-')).toBe(false);
    expect(isValidNewsSlug('a--b')).toBe(false);
    expect(isValidNewsSlug('ABC')).toBe(false);
    expect(isValidNewsSlug('a b')).toBe(false);
  });

  it('日期解析：非法值返回 null（页面降级不渲染时间，不显示 Invalid Date）', () => {
    expect(parseNewsDate(null)).toBeNull();
    expect(parseNewsDate('')).toBeNull();
    expect(parseNewsDate('not-a-date')).toBeNull();
    expect(parseNewsDate('2026-12-18T00:00:00Z')?.toISOString()).toBe('2026-12-18T00:00:00.000Z');
  });
});

describe('newsKeys.pub — 缓存键归一化', () => {
  it('page 缺省与 page=1 命中同一个 key（避免同一页两份缓存）', () => {
    expect(newsKeys.pub.list({ locale: 'zh-CN' })).toEqual(
      newsKeys.pub.list({ locale: 'zh-CN', page: 1 }),
    );
  });

  it('i18n 语言先换算成后端 locale，再进 key', () => {
    expect(newsKeys.pub.list({ locale: 'en-US' })).toEqual(
      newsKeys.pub.list({ locale: 'en' }),
    );
  });

  it('q 两端空白归一（全空白等同无搜索）', () => {
    expect(newsKeys.pub.list({ locale: 'zh-CN', q: '   ' })).toEqual(
      newsKeys.pub.list({ locale: 'zh-CN' }),
    );
  });

  it('分类不同 → key 不同', () => {
    expect(newsKeys.pub.list({ locale: 'zh-CN', category: 'company' })).not.toEqual(
      newsKeys.pub.list({ locale: 'zh-CN', category: 'research' }),
    );
  });

  it('key 落在 pub 域，且与详情/分类/标签互不重叠', () => {
    expect(newsKeys.pub.list({ locale: 'zh-CN' }).slice(0, 3)).toEqual(['news', 'pub', 'list']);
    expect(newsKeys.pub.detail('a', 'zh-CN').slice(0, 3)).toEqual(['news', 'pub', 'detail']);
    expect(newsKeys.pub.categories('zh-CN').slice(0, 3)).toEqual(['news', 'pub', 'categories']);
    expect(newsKeys.pub.tags('zh-CN').slice(0, 3)).toEqual(['news', 'pub', 'tags']);
  });
});
