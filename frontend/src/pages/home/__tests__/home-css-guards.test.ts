/**
 * 首页 CSS 守卫（阶段 3-7）
 *
 * 三条**棘轮**：只允许变好，不允许变坏。每条都写清基线、来历与降法 ——
 * 否则守卫测试会退化成「改测试让它通过」，那还不如不写。
 *
 * 覆盖范围刻意只到 `pages/home` 下与首页同族的文件，不含 `about*.css`
 * （那是 /about-platform 的样式，属另一套版式体系，行宽与字号各有约束）。
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/* vitest 把模块转译后 import.meta.url 不一定是 file: 协议（实测 ERR_INVALID_URL_SCHEME），
   所以这里用 process.cwd() 定位，并对「从 frontend/ 跑」与「从仓库根跑」两种情形都兜住。 */
const CWD = process.cwd();
const HOME_DIR = existsSync(join(CWD, 'src/pages/home'))
  ? join(CWD, 'src/pages/home')
  : join(CWD, 'frontend/src/pages/home');
const SRC_DIR = join(HOME_DIR, '..', '..');

/** 递归收集首页同族的 .css（排除 about*.css）。 */
function collectHomeCss(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      collectHomeCss(full, out);
      continue;
    }
    if (!entry.name.endsWith('.css')) continue;
    if (entry.name.startsWith('about')) continue;
    out.push(full);
  }
  return out;
}

interface Declaration {
  file: string;
  line: number;
  value: string;
}

/** 把块注释替换成等长空白（保留换行，行号不变）——
 *  否则注释里出现的 `!important`、`font-size:` 会被误计。 */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
}

/** 抓出所有 `font-size: <value>;`，注释已剥离。 */
function readFontSizes(files: string[]): Declaration[] {
  const found: Declaration[] = [];
  for (const file of files) {
    const rel = relative(HOME_DIR, file).replace(/\\/g, '/');
    stripComments(readFileSync(file, 'utf8'))
      .split(/\r?\n/)
      .forEach((text, index) => {
        const match = /font-size\s*:\s*([^;]+);/.exec(text);
        if (match) found.push({ file: rel, line: index + 1, value: match[1].trim() });
      });
  }
  return found;
}

function countMatches(file: string, pattern: RegExp): number {
  return stripComments(readFileSync(file, 'utf8'))
    .split(/\r?\n/)
    .reduce((total, line) => {
      const hits = line.match(pattern);
      return total + (hits ? hits.length : 0);
    }, 0);
}

const HOME_CSS = collectHomeCss(HOME_DIR);

/**
 * 字面值白名单：值 → 理由。键是「文件:值」，比放行整个目录更窄。
 * 想往里加东西，先问「为什么令牌里没有这一档」。
 */
const RAW_FONT_SIZE_ALLOWLIST: ReadonlyMap<string, string> = new Map([
  [
    'HomePage.css:clamp(1.75rem, 3vw, 2.5rem)',
    'Hero 副标题在 375–1440 之间的流体档；令牌是静态九档，表达不了随视口连续插值。',
  ],
  [
    'HomePage.css:clamp(2.25rem, 6vw + 1.2rem, 3.5rem)',
    '同上，CTA 的 h2 在窄屏与小桌面之间的流体档。',
  ],
  [
    'hero-signature.css:112px',
    '首屏 folio 编号 01 的字号（阶段 3-4 只换字体面，不改这个字号）。',
  ],
]);

describe('首页 CSS 守卫', () => {
  it('收集到预期的样式文件（防止守卫静默失效）', () => {
    expect(HOME_CSS.length).toBeGreaterThanOrEqual(10);
  });

  it('① 字号越档：font-size 必须走令牌，字面值需在白名单内', () => {
    const violations = readFontSizes(HOME_CSS).filter(({ file, value }) => {
      if (/^var\(--(fs|text)-/.test(value)) return false;
      return !RAW_FONT_SIZE_ALLOWLIST.has(`${file}:${value}`);
    });

    const report = violations
      .map(({ file, line, value }) => `  ${file}:${line}  font-size: ${value}`)
      .join('\n');

    expect(
      violations,
      `发现越档字号（既不是 --fs-* / --text-* 令牌，也不在白名单）：\n${report}\n` +
        '修法：优先换成 --fs-* 的某一档；确属流体档或特例，再补进 RAW_FONT_SIZE_ALLOWLIST 并写明理由。',
    ).toEqual([]);
  });

  it('② 遗留 --text-* 轨道：计数只能降不能升', () => {
    // 基线 3（原为 9，阶段 3-3 已把 6 处迁到 --fs-*）。
    // 剩下 3 处全是 --text-body-sm（14px）—— 九档 --fs-* 里**没有 14px 这一档**
    // （caption 12.8 / body 16）。归并它要么新增第十档、要么把 14 抬到 16，
    // 后者会改变 .hp-step-node / .hp-step-dot / .hp-kpi-label 三处实测密度，
    // 而这三处在 /about-platform 等子页上才渲染，本轮无法逐页视觉比对。
    // 故保留为**有据的例外**，等能验证子页时再收口。
    const BASELINE = 3;
    const legacy = readFontSizes(HOME_CSS).filter(({ value }) => /^var\(--text-/.test(value));

    expect(
      legacy.length,
      `遗留 --text-* 字号用法 ${legacy.length} 处，超过基线 ${BASELINE}：\n` +
        legacy.map(({ file, line, value }) => `  ${file}:${line}  ${value}`).join('\n'),
    ).toBeLessThanOrEqual(BASELINE);
  });

  it('③ !important：首页同族 CSS 计数只能降不能升', () => {
    // 基线 25。这是「Tailwind 工具类压过组件类」留下的补丁痕迹，
    // 正解是提高组件选择器特异性（#hp-main 前缀），不是加 !important。
    const BASELINE = 25;
    const total = HOME_CSS.reduce((sum, file) => sum + countMatches(file, /!important/g), 0);

    expect(
      total,
      `首页 CSS 的 !important 为 ${total} 处，超过基线 ${BASELINE}。` +
        '新加的一条应该改成提高特异性，而不是再压一个 !important。',
    ).toBeLessThanOrEqual(BASELINE);
  });

  it('④ 移动端救援块：!important 覆盖 h1/h2 字号的条数只能降不能升', () => {
    // styles/utilities/mobile.css 的 @media (max-width: 767px) 里有 10 条
    // !important，把 main h1/h2/.card h2 的字号压回 20/18/15px。
    // 阶段 3-1 要整块删除，但方案自己要求「按路由灰度 + 逐路由截图比对」，
    // 在无法做视觉验证之前，这里只锁住它不继续长。
    const mobileCss = join(SRC_DIR, 'styles/utilities/mobile.css');
    const BASELINE = 10;
    const total = countMatches(mobileCss, /!important/g);

    expect(
      total,
      `mobile.css 的 !important 为 ${total} 处，超过基线 ${BASELINE}。`,
    ).toBeLessThanOrEqual(BASELINE);
  });
});
