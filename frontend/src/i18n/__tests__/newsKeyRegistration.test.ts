/**
 * 莱茵新闻 i18n 注册 + 三语一致性断言
 *
 * 为什么需要（docs/news/02-frontend.md §7.4 的硬要求）：
 *   `npm run i18n:guard` 只校验 `nav` 命名空间；`pages.*` 缺键时 i18next 在
 *   en-US / de-DE 下静默显示 key 名（如 `pages.news.list.title`），页面看起来
 *   没崩，但英文/德文访客看到的是裸 key —— 属 P0 缺陷且不会有人报错。
 *
 * 本测试钉三件事：
 *   1. 页面实际消费的 `pages.news.*` 键在三语中都存在且为非空字符串
 *   2. 三语叶子键集合完全一致（结构漂移即失败）
 *   3. 插值占位符集合一致（漏写 `{{minutes}}` 会渲染出 `{{minutes}}` 字面量）
 */
import { describe, it, expect } from 'vitest';
import zhCN from '@/i18n/zh-CN/pages/news';
import enUS from '@/i18n/en-US/pages/news';
import deDE from '@/i18n/de-DE/pages/news';

type Tree = Record<string, unknown>;

/** 三个模块的默认导出都是 `{ news: {...} }`，这里统一剥到 `news` 根，键路径不含 news. */
const LOCALES: Record<string, Tree> = {
  'zh-CN': (zhCN as unknown as { news: Tree }).news,
  'en-US': (enUS as unknown as { news: Tree }).news,
  'de-DE': (deDE as unknown as { news: Tree }).news,
};

/** 展平成 `news.list.title` 形式的叶子路径集合 */
function leafKeys(tree: Tree, prefix = ''): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out.push(...leafKeys(value as Tree, path));
    } else {
      out.push(path);
    }
  }
  return out.sort();
}

function get(tree: Tree, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) => {
    if (node && typeof node === 'object') return (node as Tree)[key];
    return undefined;
  }, tree);
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)]
    .map((match) => match[1])
    .sort();
}

/** 新闻公开页实际 t() 的键（不含 news. 前缀） */
const USED_KEYS = [
  // 页头 / 列表
  'list.eyebrow',
  'list.title',
  'list.lead',
  'list.searchPlaceholder',
  'list.searchLabel',
  'list.clearSearch',
  'list.sortLabel',
  'list.sortLatest',
  'list.sortViews',
  'list.pinned',
  'list.pinnedTitle',
  'list.resultCount',
  'list.emptyTitle',
  'list.emptyDesc',
  'list.emptyFilteredTitle',
  'list.emptyFilteredDesc',
  'list.clearFilter',
  'list.errorTitle',
  'list.errorDesc',
  'list.retry',
  'list.prev',
  'list.next',
  'list.pageOf',
  'list.paginationLabel',
  'list.readingTime',
  'list.loading',
  'list.categoryLead',
  'list.tagLead',
  // 详情
  'detail.breadcrumbHome',
  'detail.breadcrumbNews',
  'detail.tocTitle',
  'detail.tocLabel',
  'detail.relatedTitle',
  'detail.tagsTitle',
  'detail.shareLabel',
  'detail.copyLink',
  'detail.copied',
  'detail.copyFailed',
  'detail.shareEmail',
  'detail.backToList',
  'detail.publishedAt',
  'detail.updatedAt',
  'detail.noTranslation',
  'detail.archivedNotice',
  'detail.coverAlt',
  'detail.notFoundTitle',
  'detail.notFoundDesc',
  'detail.notFoundSeoTitle',
  'detail.goneTitle',
  'detail.goneDesc',
  'detail.errorTitle',
  'detail.errorDesc',
  'detail.retry',
  'detail.loading',
  // 分类 / 标签
  'category.notFoundTitle',
  'category.notFoundDesc',
  'category.errorTitle',
  'category.errorDesc',
  'category.retry',
  'tag.notFoundTitle',
  'tag.notFoundDesc',
  'tag.errorTitle',
  'tag.errorDesc',
  'tag.retry',
  // 分类名兜底 / 元信息 / 地标
  'categories.all',
  'categories.company',
  'categories.product',
  'categories.regulation',
  'categories.research',
  'categories.events',
  'meta.siteName',
  'meta.defaultDescription',
  'meta.defaultKeywords',
  'nav.ariaNav',
  'breadcrumb',
] as const;

describe('pages.news i18n', () => {
  it('三语叶子键集合完全一致', () => {
    const reference = leafKeys(LOCALES['zh-CN']);
    expect(reference.length).toBeGreaterThan(80);

    for (const [locale, tree] of Object.entries(LOCALES)) {
      expect(leafKeys(tree), `${locale} 的键结构与 zh-CN 不一致`).toEqual(reference);
    }
  });

  it('页面消费的每个键在三语中都存在且非空', () => {
    for (const [locale, tree] of Object.entries(LOCALES)) {
      for (const key of USED_KEYS) {
        const value = get(tree, key);
        expect(typeof value, `${locale} 缺少 news.${key}`).toBe('string');
        expect((value as string).trim().length, `${locale} 的 news.${key} 是空串`).toBeGreaterThan(0);
      }
    }
  });

  it('插值占位符三语一致（防止某语种漏写 {{minutes}} 渲染出字面量）', () => {
    for (const key of leafKeys(LOCALES['zh-CN'])) {
      const zh = get(LOCALES['zh-CN'], key);
      if (typeof zh !== 'string') continue;
      const expected = placeholders(zh);

      for (const [locale, tree] of Object.entries(LOCALES)) {
        const value = get(tree, key);
        if (typeof value !== 'string') continue;
        expect(placeholders(value), `${locale} 的 ${key} 占位符与 zh-CN 不一致`).toEqual(expected);
      }
    }
  });

  it('英文 / 德文确实做了翻译（不是把中文原样抄过去）', () => {
    for (const locale of ['en-US', 'de-DE']) {
      const title = get(LOCALES[locale], 'list.title');
      const backToList = get(LOCALES[locale], 'detail.backToList');
      expect(title).not.toBe(get(LOCALES['zh-CN'], 'list.title'));
      expect(backToList).not.toBe(get(LOCALES['zh-CN'], 'detail.backToList'));
    }
  });
});
