/**
 * routeTitles 路由标题表测试
 *
 * 目的：让「新增页面忘记登记标题」在 CI 里变成红灯，而不是等用户发现标签页
 * 永远停在静态站点标题（改造前的真实状态：52 条受保护路由零标题）。
 *
 * 覆盖率用例遍历 router.routes（react-router v7 的路由树），所以新路由一加进来
 * 就会自动被要求登记，不需要维护第二份路径清单。
 */
import { describe, expect, it } from 'vitest';
import { router } from '@/App';
import {
  ROUTE_TITLE_RULES,
  SITE_NAME_KEY,
  matchRouteTitle,
} from '@/config/routeTitles';
import {
  composeDetailTitle,
  composePageTitle,
  truncateTitleName,
} from '@/utils/documentTitle';

interface RouteNode {
  path?: string;
  index?: boolean;
  children?: RouteNode[];
}

/** 把路由树展开成完整路径（index 路由取父路径，pathless 布局直接下钻） */
function collectPaths(routes: RouteNode[], base = ''): string[] {
  const out: string[] = [];
  for (const route of routes) {
    if (route.index) {
      out.push(base || '/');
      continue;
    }
    if (!route.path) {
      if (route.children) out.push(...collectPaths(route.children, base));
      continue;
    }
    const full = route.path.startsWith('/') ? route.path : `${base}/${route.path}`;
    out.push(full);
    if (route.children) out.push(...collectPaths(route.children, full));
  }
  return out;
}

describe('routeTitles 表结构', () => {
  it('每条规则都带 key，且 pattern 唯一', () => {
    const seen = new Set<string>();
    for (const rule of ROUTE_TITLE_RULES) {
      expect(rule.key, `规则 ${rule.pattern} 缺少 key`).toBeTruthy();
      expect(seen.has(rule.pattern), `pattern 重复：${rule.pattern}`).toBe(false);
      seen.add(rule.pattern);
    }
  });

  it('通配规则必须是最后一条', () => {
    const last = ROUTE_TITLE_RULES[ROUTE_TITLE_RULES.length - 1];
    expect(last.pattern).toBe('*');
  });

  it('首页 / 落地页 / 新闻列表是 raw（不追加站点名）', () => {
    for (const path of ['/', '/en', '/de', '/landing', '/news']) {
      expect(matchRouteTitle(path)?.raw, `${path} 应为 raw`).toBe(true);
    }
  });
});

describe('routeTitles 覆盖率', () => {
  const paths = collectPaths(router.routes as unknown as RouteNode[]).filter(
    (path) => !path.includes('*'),
  );

  it('路由树能取到路径（防止遍历逻辑静默失效）', () => {
    expect(paths.length).toBeGreaterThan(50);
    expect(paths).toContain('/dashboard');
    expect(paths).toContain('/peptide-dictionary/sequence/:code');
  });

  it.each(paths)('%s 有标题规则', (path) => {
    const rule = matchRouteTitle(path);
    expect(rule, `路由 ${path} 没有登记标题规则（config/routeTitles.ts）`).toBeDefined();
    expect(rule?.key).toBeTruthy();
  });
});

describe('matchRouteTitle 静态段优先', () => {
  const cases: Array<[string, string]> = [
    ['/', 'pages.home.seo.title'],
    ['/landing', 'pages.landing.seo.title'],
    ['/docs', 'titles.routes.docs'],
    ['/faqs', 'titles.routes.faqs'],
    ['/en/platform', 'titles.routes.platform'],
    ['/de/about-platform', 'titles.routes.aboutPlatform'],
    ['/formulas', 'nav.items.formulas'],
    ['/formulas/new', 'titles.routes.formulaNew'],
    ['/formulas/templates', 'titles.routes.formulaTemplates'],
    ['/formulas/compare', 'titles.routes.formulaCompare'],
    ['/formulas/cases', 'nav.items.caseLibrary'],
    ['/formulas/cases/12', 'titles.detail.case'],
    ['/formulas/12', 'titles.detail.formula'],
    ['/formulas/12/edit', 'titles.detail.formulaEdit'],
    ['/experiments/new', 'pages.experimentForm.titleNew'],
    ['/experiments/calendar', 'pages.experimentCalendar.title'],
    ['/experiments/share/abc', 'titles.detail.experimentShare'],
    ['/experiments/9', 'titles.detail.experiment'],
    ['/batches/new', 'titles.routes.batchNew'],
    ['/batches/9', 'titles.detail.batch'],
    ['/peptide-dictionary', 'pages.peptideCatalog.title'],
    ['/peptide-dictionary/sequence/PT-1', 'titles.detail.peptideSequence'],
    ['/peptide-dictionary/LP-01', 'titles.detail.peptide'],
    ['/en/herb-dictionary/12', 'titles.detail.herb'],
    ['/news', 'pages.news.list.title'],
    ['/news/category/company', 'pages.news.list.title'],
    ['/en/news/t/science', 'pages.news.list.title'],
    ['/news/some-article', 'pages.news.list.title'],
    ['/content/news/new', 'pages.newsAdmin.newArticle'],
    ['/content/news/7/edit', 'pages.newsAdmin.editor.title'],
    ['/trace/backward', 'titles.routes.trace'],
    ['/organizations/3', 'titles.detail.organization'],
    ['/404', 'titles.routes.notFound'],
  ];

  it.each(cases)('%s → %s', (path, key) => {
    expect(matchRouteTitle(path)?.key).toBe(key);
  });

  it('信息页固定中文标题（页面正文只有中文）', () => {
    expect(matchRouteTitle('/docs')?.lng).toBe('zh-CN');
    expect(matchRouteTitle('/careers')?.lng).toBe('zh-CN');
    expect(matchRouteTitle('/en/platform')?.lng).toBeUndefined();
  });

  it('应用页与认证页不是 seo 路由（会写 noindex）', () => {
    for (const path of ['/dashboard', '/login', '/formulas/12', '/404', '/settings']) {
      expect(matchRouteTitle(path)?.seo, `${path} 不应标记 seo`).toBeFalsy();
    }
    for (const path of ['/', '/docs', '/platform', '/news', '/peptide-dictionary']) {
      expect(matchRouteTitle(path)?.seo, `${path} 应标记 seo`).toBe(true);
    }
  });
});

describe('标题拼接', () => {
  it('静态页用「页面 · 站点」', () => {
    expect(composePageTitle('帮助文档', '莱茵分子')).toBe('帮助文档 · 莱茵分子');
  });

  it('raw 标题原样输出', () => {
    expect(composePageTitle('莱茵分子 — 药食同源 AI 配方研发平台', '莱茵分子', true)).toBe(
      '莱茵分子 — 药食同源 AI 配方研发平台',
    );
  });

  it('无页面名时回落站点名', () => {
    expect(composePageTitle('', '莱茵分子')).toBe('莱茵分子');
  });

  it('详情页用「名称 · 类型 · 站点」', () => {
    expect(composeDetailTitle('人参配伍方', '配方详情', '莱茵分子', 'zh-CN')).toBe(
      '人参配伍方 · 配方详情 · 莱茵分子',
    );
  });

  it('详情页无名称时回落「类型 · 站点」', () => {
    expect(composeDetailTitle(null, '配方详情', '莱茵分子', 'zh-CN')).toBe(
      '配方详情 · 莱茵分子',
    );
  });

  it('超长名称截断：中文 16 字、英文 32 字符', () => {
    const zh = truncateTitleName('一二三四五六七八九十一二三四五六七八', 'zh-CN');
    expect(Array.from(zh)).toHaveLength(16);
    expect(zh.endsWith('…')).toBe(true);

    const en = truncateTitleName('a'.repeat(40), 'en-US');
    expect(en).toHaveLength(32);
    expect(en.endsWith('…')).toBe(true);
  });

  it('名称里的换行与连续空格被压平', () => {
    expect(truncateTitleName('  人参\n  配伍方  ', 'zh-CN')).toBe('人参 配伍方');
  });

  it('站点名 key 是 zh 莱茵分子 / en RMFOOD / de RMFOOD 的来源', () => {
    expect(SITE_NAME_KEY).toBe('pages.home.seo.siteName');
  });
});
