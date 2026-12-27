/**
 * 章回轨守卫（Sprint 2）
 *
 * 这组断言防的是**静默失效**：轨是纯增强组件 —— 删掉 <ChapterRail />、
 * 或去掉 .hp-act 的 id/data-act，页面照常渲染、不报错、测试也全绿，
 * 但轨会永久没有激活项。这类"删了也看不出来"的接线必须有棘轮。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const CWD = process.cwd();
const SRC = existsSync(join(CWD, 'src/pages/home'))
  ? join(CWD, 'src')
  : join(CWD, 'frontend/src');
const HOME = join(SRC, 'pages/home');
const read = (p: string) => readFileSync(p, 'utf8');

describe('章回轨接线', () => {
  it('① HomePage 把 ChapterRail 渲染在 #hp-main 内部（令牌作用域）', () => {
    const page = read(join(HOME, 'HomePage.tsx'));
    expect(page.includes("from './ChapterRail'"), 'HomePage 没有引入 ChapterRail').toBe(true);

    const mainOpen = page.indexOf('<main id="hp-main"');
    const railAt = page.indexOf('<ChapterRail />');
    expect(mainOpen, 'HomePage 没有 <main id="hp-main">').toBeGreaterThan(-1);
    expect(railAt, 'HomePage 没有渲染 <ChapterRail />').toBeGreaterThan(-1);
    // 必须在 <main> 之后：字号/颜色令牌的作用域是 :is(#hp-main, …)，
    // 挂到外面时 --fs-caption 未定义，标签会退回根字号（实测 16px）。
    expect(railAt, 'ChapterRail 被渲染到 #hp-main 之外，字号令牌取不到').toBeGreaterThan(mainOpen);
  });

  it('② 三幕都带 id 与 data-act（缺一个，轨上就少一项或永远不激活）', () => {
    const page = read(join(HOME, 'HomePage.tsx'));
    for (const act of ['evidence', 'craft', 'together']) {
      expect(
        page.includes(`id="hp-act-${act}"`),
        `缺少 id="hp-act-${act}"：轨上「${act}」的锚点与 observer 目标都会失效`,
      ).toBe(true);
      expect(
        page.includes(`data-act="${act}"`),
        `缺少 data-act="${act}"：observer 拿不到幕名`,
      ).toBe(true);
    }
  });

  it('③ 轨用 aria-current 表达当前幕，且判定基于 IntersectionObserver', () => {
    const rail = read(join(HOME, 'ChapterRail.tsx'));
    expect(rail.includes('aria-current'), '轨没有 aria-current，读屏无法知道当前在哪一章').toBe(true);
    expect(rail.includes('IntersectionObserver'), '轨不再用 IntersectionObserver 判定当前幕').toBe(true);
    // 相交集合：只处理单批 entry 会在跨幕缝时把激活项置空（详见组件内注释 ②）。
    expect(
      /intersectingRef/.test(rail),
      '相交集合被删了：滚过幕缝时激活项会闪一下「无」',
    ).toBe(true);
    expect(rail.includes('rootMargin'), '轨没有 rootMargin，中带会退化成整个视口').toBe(true);
  });

  it('④ 三语都提供章回轨文案（幕名 + 无障碍名）', () => {
    for (const locale of ['zh-CN', 'en-US', 'de-DE']) {
      const text = read(join(SRC, `i18n/${locale}/pages/home.ts`));
      expect(text.includes('railLabel'), `${locale}: 缺少 acts.railLabel`).toBe(true);
      const labels = text.match(/label: '/g)?.length ?? 0;
      expect(labels, `${locale}: 幕名 label 少于 3 个`).toBeGreaterThanOrEqual(3);
    }
  });
});
