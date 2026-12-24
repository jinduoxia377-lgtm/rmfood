/**
 * documentTitle 全路由标题断言（jsdom）
 *
 * 受保护路由无法在 CI 里登录后逐页点检（后端账号不在测试环境），
 * 所以直接对「路由 → 标题」这条纯函数链路做断言：applyDocumentTitle 是
 * TitleManager 调用的同一个函数，覆盖全部 100+ 条路由规则（含 52 条应用页）。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { ROUTE_TITLE_RULES } from '@/config/routeTitles';
import { applyDocumentTitle, setDynamicTitle } from '@/utils/documentTitle';

/** 把路由模式里的参数替换成具体值 */
function concretePath(pattern: string): string {
  return pattern.replace(/:[^/]+/g, '42');
}

/** 该规则在中文下应得的标题 */
function expectedTitle(pattern: string, key: string, raw = false, lng?: string): string {
  const page = i18n.t(key, { lng: lng ?? 'zh-CN' });
  const site = i18n.t('pages.home.seo.siteName', { lng: lng ?? 'zh-CN' });
  return raw ? page : `${page} · ${site}`;
}

describe('applyDocumentTitle 全路由', () => {
  beforeEach(() => {
    document.title = '初始标题';
    document.head
      .querySelectorAll('link[rel="canonical"], meta[name="robots"], meta[name="description"]')
      .forEach((el) => el.remove());
  });

  const cases = ROUTE_TITLE_RULES.filter((rule) => rule.pattern !== '*');

  it.each(cases.map((rule) => [rule.pattern, rule] as const))(
    '%s',
    (pattern, rule) => {
      const path = concretePath(pattern);
      applyDocumentTitle(path);
      expect(document.title).toBe(
        expectedTitle(pattern, rule.key, rule.raw, rule.lng),
      );
    },
  );

  it('未知路径回落 404 标题', () => {
    applyDocumentTitle('/totally-unknown');
    expect(document.title).toBe('页面未找到 · 莱茵分子');
  });
});

describe('applyDocumentTitle 语言', () => {
  it('英文界面用 RMFOOD 与英文页面名', async () => {
    await i18n.changeLanguage('en-US');
    // 应用壳路径不带语言前缀，语言由 i18n 当前语言决定
    applyDocumentTitle('/dashboard');
    expect(document.title).toBe(`${i18n.t('nav.items.dashboard')} · RMFOOD`);
    await i18n.changeLanguage('zh-CN');
  });

  it('德文界面用德文页面名', async () => {
    await i18n.changeLanguage('de-DE');
    applyDocumentTitle('/de/platform');
    expect(document.title).toBe('Plattform · RMFOOD');
    await i18n.changeLanguage('zh-CN');
  });

  it('仅中文的信息页在英文界面下仍是中文标题', async () => {
    await i18n.changeLanguage('en-US');
    applyDocumentTitle('/docs');
    expect(document.title).toBe('帮助文档 · 莱茵分子');
    await i18n.changeLanguage('zh-CN');
  });
});

describe('详情页标题', () => {
  beforeEach(() => {
    i18n.changeLanguage('zh-CN');
    document.title = '';
  });

  it('登记实体名后为「名称 · 类型 · 站点」', () => {
    setDynamicTitle('/formulas/7', '人参配伍方');
    applyDocumentTitle('/formulas/7');
    expect(document.title).toBe('人参配伍方 · 配方详情 · 莱茵分子');
    setDynamicTitle('/formulas/7', null);
  });

  it('实体名未就绪时为「类型 · 站点」', () => {
    setDynamicTitle('/experiments/9', null);
    applyDocumentTitle('/experiments/9');
    expect(document.title).toBe('实验详情 · 莱茵分子');
  });

  it('实体名不会泄漏到同路径的其他页面', () => {
    setDynamicTitle('/formulas/7', '人参配伍方');
    applyDocumentTitle('/formulas/8');
    expect(document.title).toBe('配方详情 · 莱茵分子');
    setDynamicTitle('/formulas/7', null);
  });
});

describe('应用页 head 收敛', () => {
  beforeEach(() => {
    document.head
      .querySelectorAll('link[rel="canonical"], meta[name="robots"], meta[name="description"], script[data-seo-script]')
      .forEach((el) => el.remove());
  });

  it('进入登录页时清掉公开页残留的 canonical / description / JSON-LD，并写 noindex', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<link rel="canonical" href="https://rmfood.cn/docs" />' +
        '<meta name="description" content="帮助文档" />' +
        '<script type="application/ld+json" data-seo-script>{}</script>',
    );

    applyDocumentTitle('/login');

    expect(document.title).toBe('登录 · 莱茵分子');
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.querySelector('meta[name="description"]')).toBeNull();
    expect(document.querySelector('script[data-seo-script]')).toBeNull();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    );
  });

  it('进入公开页时不清 canonical（由 SEO 组件接管）', () => {
    document.head.insertAdjacentHTML(
      'beforeend',
      '<link rel="canonical" href="https://rmfood.cn/docs" />',
    );
    applyDocumentTitle('/docs');
    expect(document.querySelector('link[rel="canonical"]')).not.toBeNull();
  });
});
