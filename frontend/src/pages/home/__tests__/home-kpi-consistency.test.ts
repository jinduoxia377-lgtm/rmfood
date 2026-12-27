/**
 * 首页 KPI 数据一致性守卫（Sprint 0）
 *
 * 这组断言防的是**已经发生过一次**的事故：接口给出 DFBP 11,730 / 官方目录 106，
 * 而首屏证据条与数据底座仍写着 11,660 / 106（静态旧值），两个数字同屏矛盾。
 *
 * 纪律：静态兜底值只在接口失败时显示，但它本身必须是**当前核验值**，
 * 否则接口一抖，页面就退回旧数。所以这里锁三件事：
 *   1) 静态兜底的 DFBP 总量在首屏证据条与账本两处都存在（不是只改一处）；
 *   2) 官方目录 106 与平台标记 101 的口径字符串仍在（两者不是同一个数）；
 *   3) 组件确实把 live 值接到 UI 上（kpiState 传递 + live 覆盖逻辑仍在）。
 *
 * 这是棘轮：只允许数字随数据方更新而同步改，不允许悄悄退回旧值。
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

/** 三语各自的 DFBP 总量写法（中文/英文千分位逗号，德文千分位点） */
const LOCALES = [
  { code: 'zh-CN', dfbp: '11,730', platform: '101' },
  { code: 'en-US', dfbp: '11,730', platform: '101' },
  { code: 'de-DE', dfbp: '11.730', platform: '101' },
];

describe('首页 KPI 数据一致性', () => {
  it('① 三语的 DFBP 静态兜底 = 11,730，且首屏与账本两处一致', () => {
    for (const { code, dfbp } of LOCALES) {
      const text = read(join(SRC, `i18n/${code}/pages/home.ts`));
      const hits = text.split(dfbp).length - 1;
      expect(
        hits,
        `${code}: 静态兜底里 ${dfbp} 出现 ${hits} 次，应 ≥2（首屏证据条 + 数据底座账本）。` +
          '接口失败时只改一处会让两处数字互相矛盾。',
      ).toBeGreaterThanOrEqual(2);
      // 旧的 11,660 必须彻底消失：它既是错误值，也是「只改一处」的指纹。
      expect(text.includes('11,660') || text.includes('11.660'), `${code}: 仍存在旧值 11,660`).toBe(false);
    }
  });

  it('② 官方目录 106 与平台标记的口径文案仍在（两者不是同一个数）', () => {
    for (const { code } of LOCALES) {
      const text = read(join(SRC, `i18n/${code}/pages/home.ts`));
      expect(text.includes('106'), `${code}: 缺少官方目录 106 项口径`).toBe(true);
      // 平台标记数是运行时注入的（{{count}}），i18n 里不该写死数字 ——
      // 写死就等于把「接口失败时的兜底」交给文案维护，接口一抖就对不上。
      expect(
        text.includes('{{count}}'),
        `${code}: 缺少平台标记 {{count}} 插值（口径说明里必须并列两个数）`,
      ).toBe(true);
    }
    // 静态兜底的 101 只在组件里，且必须存在。
    const ledger = read(join(HOME, 'sections/DataFoundationSection.tsx'));
    expect(ledger.includes("'101'"), '组件缺少平台标记 101 的静态兜底').toBe(true);
  });

  it('③ 组件仍把 live KPI 接到 UI（防止有人删掉 live 覆盖、只留静态）', () => {
    const page = read(join(HOME, 'HomePage.tsx'));
    expect(page.includes('useHomeKpis'), 'HomePage 不再取 live KPI').toBe(true);
    expect(
      /<Hero[^>]*kpiState=\{kpiState\}/.test(page),
      'HomePage 没有把 kpiState 传给 Hero',
    ).toBe(true);
    expect(
      /<DataFoundationSection[^>]*kpiState=\{kpiState\}/.test(page),
      'HomePage 没有把 kpiState 传给 DataFoundationSection',
    ).toBe(true);

    const ledger = read(join(HOME, 'sections/DataFoundationSection.tsx'));
    expect(ledger.includes('liveValues'), '账本没有 live 覆盖数组').toBe(true);
    expect(
      /liveValues\[i\]\s*!= null/.test(ledger),
      '账本没有按行优先取 live 值',
    ).toBe(true);
    expect(
      ledger.includes("'101'"),
      '账本丢失平台标记 101 的静态兜底（接口失败时会显示 —）',
    ).toBe(true);
  });
});
