import React, { useEffect, useState } from 'react';
import {
  Sun, Moon, Monitor, Gauge, Eye, Palette, Type, RotateCcw, Accessibility,
  Square, Download,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  useThemeStore, useIsDarkMode,
  type TransitionType, type AccessibilityMode,
} from '@/theme';
import {
  APPLE_HIG_PALETTES, ACCENT_PALETTES, SECONDARY_PALETTES,
  FONT_SCALES, FONT_SCHEME_META, getPaletteScales, getBrandFamilyScales,
  RADIUS_SCALE_META, RADIUS_SCALES,
  type BrandColorPalette,
} from './theme-palette';
import { ThemeImport } from '../../theme/ThemeImport';

/**
 * ThemePanel — 全站主题控制核心模块（嵌入 SettingsPage「主题」tab）
 *
 * 设计原则（执行方案《RMFOOD-主题设置模块系统性控制执行方案》基线 1）：
 *  - **单通道落地**：所有覆盖一律经
 *      applyCustomTheme → mergeThemeOverrides → generateCSSVariables → applyThemeToDOM
 *    UI 层**不得**直接 `root.style.setProperty`（GATE-17 门禁拦截）。
 *    旧实现里 `applyFontScale` / `applyBrandScale` 两条直写路径已被删除：
 *    它们只改当前明暗模式的 3 个档 / 3 个正文字号，既造不成整档一致，
 *    又因写在 inline 上而无法区分 `:root` 与 `.dark` 作用域。
 *  - §8.2 U-4：状态读写一律走 useThemeStore()
 *  - §8.2 U-6：**选中态从 store 派生**（paletteKey / fontScale 持久化），
 *    禁止 `aria-checked={false}` 这类写死值 —— 用户必须看得出当前生效方案。
 *  - §4.3 C-24：选中态用 .border-primary-main + .bg-primary-container
 *    （不可反转，非 400..950 色阶配白字），双模式对比度合规
 *  - §10.3 GATE-12/13：只用 L1 已登记语义类 / L0 已登记令牌
 *
 * 十一区块：
 *  ① 明暗三态切换（light/dark/system，setThemeMode）
 *  ② 跟随系统实时状态（matchMedia 只读 + useIsDarkMode）
 *  ③ 切换过渡动画（fade/scale/none，setTransitionType）
 *  ④ 减少动画开关（motionPreferences，setMotionPreferences）
 *  ⑤ 明暗实时预览（随当前明暗即时渲染的迷你卡片）
 *  ⑥ 快捷键实际绑定（Ctrl+Shift+T 在明暗间切换）
 *  ⑦ 字体方案（紧凑/标准/宽松 → 完整 L0 排版档 12 键，--text-* 令牌）
 *  ⑧ 配色方案（Apple HIG 系统色板 → 主色阶整档 11/11 双作用域注入）
 *  ⑧b 次色方案（--color-secondary-* 整档 11/11 + 6 语义令牌，双作用域）
 *  ⑧c 强调色方案（--color-accent-* 整档 11/11 + 6 语义令牌，双作用域）
 *  ⑨ 无障碍模式四态（normal/high-contrast/reading/color-blind，setAccessibilityMode）
 *     —— C3：四态原只在侧栏 ThemeSwitcher 的下拉里可达，/settings 主入口反而够不着。
 *     主入口补全后 Switcher 退化为轻量明暗切换器（C5），不再重复/丢失功能。
 *  ⑩ 圆角方案（锐利/标准/圆润 → --radius-* 令牌，Tailwind rounded-* 即解析到它）
 *  ⑪ 配置备份（导出 JSON / 导入 JSON，跨设备还原）
 *
 * ⑩ 为何不做「间距」方案：--space-* 未登记进 index.css 的 @theme，Tailwind 的
 * p-* / m-* / gap-* 工具类不解析到它；全项目仅 24 处显式 var(--space-*)（主要是
 * 登录页与侧栏边距）。加控件会「点了几乎看不到变化」，是误导性设置，故不做。
 *
 * ⑦⑧ 持久性：覆盖累计进 store.runtimeOverrides 并持久化，冷启动由 initialize()
 * 回放，刷新后配色/字号/明暗三者全部保持（GATE-15 断言）。
 * ⑧ 的色阶走运行时 `<style>` 双作用域块（见 theme-palette 的档位单调性说明），
 * 切明暗模式不再丢失配色。
 * ⑨ 的 accessibilityMode 已由 partialize 持久化，刷新后保持。
 */
export const ThemePanel: React.FC = () => {
  const {
    mode, setThemeMode,
    applyCustomTheme, resetToDefault,
    transitionType, setTransitionType,
    motionPreferences, setMotionPreferences,
    paletteKey, secondaryPaletteKey, accentPaletteKey,
    fontScale, radiusScale,
    accessibilityMode, setAccessibilityMode,
  } = useThemeStore();
  const isDark = useIsDarkMode();

  // ⑦⑧⑩ 的选中态基线：未做任何选择时视同「默认绿」「标准」字号与「标准」圆角。
  // E3 的次色 / 强调色同样沿用「未选择 = 视同 L0 默认」，保证刷新前后 UI 一致。
  const activePalette = paletteKey || 'green';
  const activeSecondaryPalette = secondaryPaletteKey || 'blue';
  const activeAccentPalette = accentPaletteKey || 'purple';
  const activeFontScale = fontScale || 'standard';
  const activeRadiusScale = radiusScale || 'standard';

  // ── ⑥ Ctrl+Shift+T 快捷键实际绑定（在 light/dark 间切换）──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't'))) return;
      e.preventDefault();
      const st = useThemeStore.getState();
      const next = st.mode === 'light' ? 'dark' : 'light';
      if (st.motionPreferences?.reducedMotion || st.transitionType === 'none') {
        st.setTransitionType('none');
        st.setThemeMode(next);
        st.setTransitionType('fade');
      } else {
        st.setThemeMode(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── ② 系统偏好实时状态（只读 matchMedia + 订阅 change）──
  const [systemPref, setSystemPref] = useState<'light' | 'dark' | 'unknown'>('unknown');
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSystemPref('unknown');
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemPref(mq.matches ? 'dark' : 'light');
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const MODES = [
    { mode: 'light' as const, icon: Sun, label: '浅色', desc: '明亮清爽，适合白天' },
    { mode: 'dark' as const, icon: Moon, label: '深色', desc: '护眼沉浸，适合夜间' },
    { mode: 'system' as const, icon: Monitor, label: '跟随系统', desc: '自动适配系统偏好' },
  ];

  const TRANSITIONS: { t: TransitionType; label: string; desc: string }[] = [
    { t: 'fade', label: '淡入淡出', desc: '柔和过渡（默认）' },
    { t: 'scale', label: '缩放', desc: '轻微缩放过渡' },
    { t: 'none', label: '无过渡', desc: '即时切换' },
  ];

  // ⑨ 无障碍模式四态（C3：原仅侧栏 ThemeSwitcher 下拉可达，主入口补全）
  // 状态走 store（持久化），DOM 副作用 data-a11y-mode / data-reading-mode 由
  // setAccessibilityMode → applyThemeWithTransition → syncA11yAttributes 统一写入。
  const A11Y_MODES: { key: AccessibilityMode; label: string; desc: string }[] = [
    { key: 'normal', label: '标准', desc: '默认视觉' },
    { key: 'high-contrast', label: '高对比度', desc: '增强前景/背景对比' },
    { key: 'reading', label: '阅读模式', desc: '纸感底色，长文舒适' },
    { key: 'color-blind', label: '色觉辅助', desc: '规避红绿混淆' },
  ];

  // ── ⑦ 字体方案（完整 L0 排版档 12 键 → --text-* 令牌）──
  const FONT_SIZES = FONT_SCHEME_META.map((s) => ({
    key: s.key,
    label: s.label,
    desc: s.desc,
    base: FONT_SCALES[s.key].body,
  }));

  // ── ⑧ 配色方案（Apple HIG 系统色板，含明暗双值 + 整档色阶）──
  const PALETTES = APPLE_HIG_PALETTES;

  /**
   * ⑦ 应用字体方案。
   *
   * FONT_SCALES 产出 12 个 L0 排版键（body / bodySm / caption / bodyLg /
   * overline / tiny / h1..h6），generateCSSVariables 经 toKebab 生成
   * `--text-body-sm` 这类正确命名后写入 inline。
   * 排版令牌在两种模式下取值相同，inline 单作用域即正确，无需双作用域块。
   * （旧实现只注入 3 个键，且直写 inline，既覆盖不全又绕过持久化通道。）
   */
  const applyFont = (key: string) => {
    applyCustomTheme(
      { typography: { fontSize: FONT_SCALES[key] } },
      { fontScale: key },
    );
  };

  /**
   * ⑧ 应用配色方案。
   *
   * 全部 primary 令牌都走运行时 `<style>` 双作用域块（见 theme.presets 的
   * generateModeRampCSS），因为整族都是**模式相关**的：
   *  - `--color-primary-<档>` 模式反转（base.css 100 浅→950 深、dark.css 反之，
   *    暗色值作用域在 `.dark`）。
   *  - `--color-primary` / `-container` / `-surface` / `-text` / `-rgb` 在 base.css
   *    与 dark.css 各有一份不同取值。
   *
   * inline 自定义属性优先级高于任何非 !important 选择器，在 <html> 上写入会
   * **同时压过** `:root` 与 `.dark` —— 所以这两类令牌都不能走 inline：
   * 档位令牌会形成「500-700 换色、两头仍是品牌绿」的断裂梯度；语义令牌会形成
   * 「选蓝色后 --color-primary-container 仍是品牌绿 #d1fae5」的混排
   *（实测复现）。整档同向替换 + 语义族按同一模式推导，保证单调性与内部一致。
   *
   * 因 `--color-primary` 已由双作用域块按模式给出，`colors.primary.main` 只需
   * 携带规范锚点（亮色值），不再需要 isDark 分支；该字段其余仍用于图表等
   * 读取 theme.colors 的数据面。
   *
   * 旧实现 applyBrandScale 只改 500/600/700 三档并直写 inline —— 既产生断裂
   * 梯度，又因 inline 压过 .dark 导致暗色模式错用亮色值，且完全不持久化。
   */
  const applyPalette = (p: (typeof PALETTES)[number]) => {
    const scales = getPaletteScales(p);
    applyCustomTheme(
      {
        colors: {
          primary: {
            main: p.light,
            light: p.sub,
            dark: p.subDark,
            contrastText: p.contrastText,
          },
        },
        modeRamps: { primary: scales.light, primaryDark: scales.dark },
      },
      { paletteKey: p.key },
    );
  };

  /**
   * ⑧b / ⑧c 应用次色 / 强调色方案（E3）。
   *
   * 与主色同一套双作用域机制（见 theme.presets 的 generateModeRampCSS）：
   * 整族 11 档 + 语义令牌（-main / -rgb / -hover / -container / -surface /
   * -surface-deep）都写进运行时 `<style>` 的 `:root` / `.dark` 块，
   * generateCSSVariables 对这两族让位，避免 inline 同时压过两个作用域。
   *
   * 次色与强调色的 L0 锚点在两种模式下相同（base.css:46 / dark.css:42 同为
   * #3b82f6），故一份锚点即可派生两组作用域 —— 明暗差异由档位反转承载，
   * 与主色维护 light/dark 两个锚点不同。
   *
   * 内外角色名不一致：强调色的对外/令牌族名是 `accent`，而 ThemeConfig 的内部
   * 角色名是 `tertiary`（COLOR_MAIN_TO_L0 的 'tertiary-main' → --color-accent），
   * 故 colors 里必须写 tertiary，modeRamps 里写 accent。
   */
  const applyBrandPalette = (family: 'secondary' | 'accent', p: BrandColorPalette) => {
    const scales = getBrandFamilyScales(family, p);
    const role = family === 'secondary' ? 'secondary' : 'tertiary';
    applyCustomTheme(
      {
        colors: {
          [role]: {
            main: p.anchor,
            light: p.anchor,
            dark: p.anchor,
            contrastText: p.anchor,
          },
        },
        modeRamps: {
          [family]: scales.light,
          [`${family}Dark`]: scales.dark,
        },
      },
      family === 'secondary'
        ? { secondaryPaletteKey: p.key }
        : { accentPaletteKey: p.key },
    );
  };

  const handleReset = () => {
    // resetToDefault 清空 runtimeOverrides → applyThemeToDOM 同时清除 <html>
    // 内联自定义属性与运行时色阶 <style>，回到 L0 基线。无需手动 removeProperty。
    resetToDefault();
  };

  // ── ⑩ 圆角方案（--radius-* 令牌）──
  const RADIUS_SIZES = RADIUS_SCALE_META.map((s) => ({
    key: s.key,
    label: s.label,
    desc: s.desc,
    lg: s.lg,
  }));

  /**
   * ⑩ 应用圆角方案。
   *
   * --radius-* 登记在 index.css 的 @theme 里，Tailwind 的 rounded-* 工具类即解析
   * 到这些令牌（rounded-lg 1 959 处 / full 968 / xl 817 / md 307 / 2xl 115 /
   * sm 30，rounded-xs 0 处）。写 inline 会按 inline 优先级压过 :root 的定义，
   * 从而影响全站 rounded-* —— 这正是「圆角」设置想要的作用范围。
   *
   * 与色阶不同，--radius-* **不是模式相关的**（base.css 一份，dark.css 无覆盖），
   * 所以 inline 单作用域即正确，无需运行时 <style> 双作用域块；重置由
   * resetToDefault → clearInlineCustomProps + 重新注入 L0 承担。
   *
   * standard 档与 base.css L0 逐值一致，选它等于无变化。
   */
  const applyRadius = (key: string) => {
    applyCustomTheme(
      { borderRadius: RADIUS_SCALES[key] },
      { radiusScale: key },
    );
  };

  /**
   * 导出当前主题配置为 JSON 文件。
   *
   * 导出的是 store 的持久化快照（activeTheme + 模式 + 无障碍 + 覆盖态），
   * 可直接用下方「导入」还原到另一台设备。
   */
  const handleExport = () => {
    const st = useThemeStore.getState();
    const json = st.exportTheme();
    const stamp = new Date().toISOString().slice(0, 10);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rmfood-theme-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 稍后释放，避免部分浏览器因立即 revoke 导致下载中断
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const cardBase = 'rounded-2xl border border-neutral-200 dark:border-neutral-700 surface-card p-5';
  const headBase = 'flex items-center gap-2.5 mb-4';
  const headTitle = 'text-sm font-semibold text-neutral-900';
  const tileActive = 'border-primary-main bg-primary-container';
  const tileIdle = 'border-neutral-200 dark:border-neutral-700 surface-hover';

  return (
    <div className="space-y-6">
      {/* ═══ ① 明暗三态切换 ═══ */}
      <section className={cardBase} aria-labelledby="tp-mode-h">
        <div className={headBase}>
          <Sun size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-mode-h" className={headTitle}>外观模式</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">快捷键 Ctrl+Shift+T 即时明暗切换</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="明暗模式">
          {MODES.map(({ mode: m, icon: Icon, label, desc }) => {
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setThemeMode(m)}
                className={cn(
                  'relative flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
              >
                <Icon size={22} className={active ? 'text-primary-main' : 'text-neutral-700'} aria-hidden />
                <span className={cn('text-sm font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{label}</span>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{desc}</span>
                {active && (
                  <span
                    className="absolute top-2.5 right-2.5 text-xs font-semibold text-primary-700"
                    aria-hidden
                  >
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* ═══ ② 跟随系统实时状态 ═══ */}
      <section className={cardBase} aria-labelledby="tp-sys-h">
        <div className={headBase}>
          <Monitor size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-sys-h" className={headTitle}>跟随系统</h3>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-neutral-700">
              {mode === 'system'
                ? '当前「跟随系统」，将自动匹配下方系统偏好'
                : '当前为手动模式，系统偏好变化不会自动切换'}
            </p>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">系统偏好变化时自动同步（无需刷新）</p>
          </div>
          <div
            className={cn(
              'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium',
              systemPref === 'dark' ? 'border-neutral-700 bg-neutral-800 text-neutral-100'
                : systemPref === 'light' ? 'border-neutral-200 bg-white dark:bg-neutral-900 text-neutral-700'
                : 'border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]'
            )}
            role="status"
            aria-live="polite"
          >
            {systemPref === 'dark' ? <Moon size={14} aria-hidden /> : <Sun size={14} aria-hidden />}
            系统当前：<span className="font-semibold">{systemPref === 'dark' ? '深色' : systemPref === 'light' ? '浅色' : '检测中'}</span>
          </div>
        </div>
      </section>

      {/* ═══ ③ 切换过渡动画 ═══ */}
      <section className={cardBase} aria-labelledby="tp-trans-h">
        <div className={headBase}>
          <Gauge size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-trans-h" className={headTitle}>明暗切换过渡</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="过渡动画">
          {TRANSITIONS.map(({ t, label, desc }) => {
            const active = transitionType === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTransitionType(t)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
              >
                <span className={cn('text-sm font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{label}</span>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{desc}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ═══ ④ 减少动画 ═══ */}
      <section className={cardBase} aria-labelledby="tp-motion-h">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 id="tp-motion-h" className={headTitle}>减少动画</h3>
            <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-1">开启后停用全部过渡动画（系统「减弱动态效果」偏好会自动同步此开关）</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={motionPreferences.reducedMotion}
            aria-label="切换减少动画"
            onClick={() => setMotionPreferences({ reducedMotion: !motionPreferences.reducedMotion })}
            className={cn(
              'relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
              motionPreferences.reducedMotion ? 'bg-primary-main' : 'border border-neutral-300 dark:border-neutral-700'
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white dark:bg-neutral-900 shadow transition-transform',
                motionPreferences.reducedMotion ? 'translate-x-5' : 'translate-x-0'
              )}
              aria-hidden
            />
          </button>
        </div>
      </section>

      {/* ═══ ⑨ 无障碍模式（C3：从侧栏 Switcher 迁入主入口）═══ */}
      <section className={cardBase} aria-labelledby="tp-a11y-h">
        <div className={headBase}>
          <Accessibility size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-a11y-h" className={headTitle}>无障碍模式</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">
            {A11Y_MODES.find((m) => m.key === accessibilityMode)?.label ?? '标准'}
          </span>
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3" role="radiogroup" aria-label="无障碍模式">
          {A11Y_MODES.map((m) => {
            const active = accessibilityMode === m.key;
            return (
              <button
                key={m.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${m.label}无障碍模式`}
                onClick={() => setAccessibilityMode(m.key)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
              >
                <span className={cn('text-sm font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{m.label}</span>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{m.desc}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          写入 <code className="font-mono">data-a11y-mode</code> / <code className="font-mono">data-reading-mode</code>，
          刷新后保持；「重置默认」回到标准模式
        </p>
      </section>

      {/* ═══ ⑤ 明暗实时预览 ═══ */}
      <section className={cardBase} aria-labelledby="tp-preview-h">
        <div className={headBase}>
          <Eye size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-preview-h" className={headTitle}>实时预览</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">{isDark ? '深色' : '浅色'}模式即时渲染</span>
        </div>
        <div
          className={cn(
            'rounded-xl border p-4 transition-colors',
            isDark ? 'border-neutral-700 bg-neutral-900' : 'border-neutral-200 bg-white dark:bg-neutral-900'
          )}
          aria-label="当前明暗预览卡片"
        >
          <div className="flex items-center gap-3">
            <div
              className="surface-primary flex h-10 w-10 items-center justify-center rounded-lg"
              aria-hidden
            >
              {isDark ? <Moon size={18} /> : <Sun size={18} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className={cn('h-2.5 w-28 rounded-full', isDark ? 'bg-neutral-600' : 'bg-neutral-300')} />
              <div className={cn('mt-2 h-2 w-44 rounded-full', isDark ? 'bg-neutral-700' : 'bg-neutral-200')} />
            </div>
          </div>
          <button
            type="button"
            className={cn(
              'surface-primary mt-4 w-full rounded-lg py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
            )}
          >
            主按钮示例（.surface-primary：不可反转表面 + 白色前景）
          </button>
        </div>
      </section>

      {/* ═══ ⑦ 字体方案 ═══ */}
      <section className={cardBase} aria-labelledby="tp-font-h">
        <div className={headBase}>
          <Type size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-font-h" className={headTitle}>字体大小</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">调整全局正文字号</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="字体大小">
          {FONT_SIZES.map((f) => {
            const active = activeFontScale === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${f.label}字号方案`}
                onClick={() => applyFont(f.key)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
              >
                <span className={cn('text-sm font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{f.label}</span>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{f.desc}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          当前：{FONT_SIZES.find((f) => f.key === activeFontScale)?.label ?? '标准'}
          · 覆盖 12 个 L0 排版档，刷新后保持；「重置默认」回到标准字号
        </p>
      </section>

      {/* ═══ ⑧ 配色方案（Apple HIG）═══ */}
      <section className={cardBase} aria-labelledby="tp-palette-h">
        <div className={headBase}>
          <Palette size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-palette-h" className={headTitle}>配色方案</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">参照 Apple HIG 系统色板</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3" role="radiogroup" aria-label="配色方案">
          {PALETTES.map((p) => {
            const active = activePalette === p.key;
            const swatch = isDark ? p.dark : p.light;
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${p.name}配色方案`}
                onClick={() => applyPalette(p)}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
                title={`${p.name}：${p.note}`}
              >
                <span
                  className="h-8 w-8 rounded-full border border-black/10"
                  style={{ background: swatch }}
                  aria-hidden
                />
                <span className={cn('text-xs font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{p.name}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          当前：{PALETTES.find((p) => p.key === activePalette)?.name ?? '默认绿'}
          · 整档 10 档同步注入，明暗双作用域，切模式不丢失；「重置默认」恢复品牌默认绿
        </p>
        <div className="mt-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 surface-hover px-3.5 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
          >
            <RotateCcw size={14} aria-hidden /> 重置默认
          </button>
        </div>
      </section>

      {/* ═══ ⑧b 次色方案（E3）═══ */}
      <section className={cardBase} aria-labelledby="tp-secondary-palette-h">
        <div className={headBase}>
          <Palette size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-secondary-palette-h" className={headTitle}>次色方案</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">--color-secondary-*</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3" role="radiogroup" aria-label="次色方案">
          {SECONDARY_PALETTES.map((p) => {
            const active = activeSecondaryPalette === p.key;
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${p.name}次色方案`}
                onClick={() => applyBrandPalette('secondary', p)}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
                title={`${p.name}：${p.note}`}
              >
                <span
                  className="h-8 w-8 rounded-full border border-black/10"
                  style={{ background: p.anchor }}
                  aria-hidden
                />
                <span className={cn('text-xs font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{p.name}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          当前：{SECONDARY_PALETTES.find((p) => p.key === activeSecondaryPalette)?.name ?? '海洋蓝'}
          · 11 档整阶 + 6 个语义令牌（container / surface 等）同步，1 922 处引用受益
        </p>
      </section>

      {/* ═══ ⑧c 强调色方案（E3）═══ */}
      <section className={cardBase} aria-labelledby="tp-accent-palette-h">
        <div className={headBase}>
          <Palette size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-accent-palette-h" className={headTitle}>强调色方案</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">--color-accent-*</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3" role="radiogroup" aria-label="强调色方案">
          {ACCENT_PALETTES.map((p) => {
            const active = activeAccentPalette === p.key;
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${p.name}强调色方案`}
                onClick={() => applyBrandPalette('accent', p)}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
                title={`${p.name}：${p.note}`}
              >
                <span
                  className="h-8 w-8 rounded-full border border-black/10"
                  style={{ background: p.anchor }}
                  aria-hidden
                />
                <span className={cn('text-xs font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{p.name}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          当前：{ACCENT_PALETTES.find((p) => p.key === activeAccentPalette)?.name ?? '生物紫'}
          · 11 档整阶 + 6 个语义令牌同步，1 540 处引用受益
        </p>
      </section>

      {/* ═══ ⑩ 圆角方案（--radius-* 令牌）═══ */}
      <section className={cardBase} aria-labelledby="tp-radius-h">
        <div className={headBase}>
          <Square size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-radius-h" className={headTitle}>圆角</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">全站 rounded-* 生效</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="圆角方案">
          {RADIUS_SIZES.map((r) => {
            const active = activeRadiusScale === r.key;
            return (
              <button
                key={r.key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`${r.label}圆角方案`}
                onClick={() => applyRadius(r.key)}
                className={cn(
                  'relative flex flex-col items-center gap-2.5 rounded-xl border-2 p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  active ? tileActive : tileIdle
                )}
                title={`${r.label}：${r.desc}`}
              >
                <span
                  className="h-8 w-8 border-2 border-primary-main"
                  style={{ borderRadius: r.lg }}
                  aria-hidden
                />
                <span className={cn('text-sm font-medium', active ? 'text-neutral-900' : 'text-neutral-700')}>{r.label}</span>
                <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)]">{r.desc}</span>
                {active && (
                  <span className="absolute top-2.5 right-2.5 text-xs font-semibold text-primary-700" aria-hidden>✓</span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] mt-2">
          当前：{RADIUS_SIZES.find(r => r.key === activeRadiusScale)?.label ?? '标准'}
          · 影响 rounded-lg 1 959 处 / rounded-full 968 处 / rounded-xl 817 处等，刷新后保留
        </p>
      </section>

      {/* ═══ ⑪ 配置备份：导出 / 导入 ═══ */}
      <section className={cardBase} aria-labelledby="tp-io-h">
        <div className={headBase}>
          <Download size={18} className="text-primary-main" aria-hidden />
          <h3 id="tp-io-h" className={headTitle}>配置备份</h3>
          <span className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] ml-auto">跨设备迁移当前全部设置</span>
        </div>
        <p className="text-sm text-neutral-700 dark:text-neutral-300 mb-4">
          把当前配色 / 字号 / 圆角 / 明暗 / 无障碍设置导出为 JSON，可在另一台设备上导入还原。
        </p>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">导出</p>
            <button
              type="button"
              onClick={handleExport}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-300 surface-hover px-4 py-2.5 text-sm font-medium text-neutral-700 transition-colors hover:border-primary-main hover:text-primary-main dark:border-neutral-600 dark:text-neutral-300 dark:hover:border-primary-main dark:hover:text-primary-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
            >
              <Download size={16} aria-hidden />
              <span>下载 JSON 配置</span>
            </button>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-neutral-700 dark:text-neutral-300">导入</p>
            <ThemeImport hint="选择 JSON 配置文件" />
          </div>
        </div>
      </section>

      {/* 当前状态摘要（全部从 store 派生，U-6） */}
      <p className="text-xs text-[color:var(--text-muted)] dark:text-[color:var(--text-secondary)] px-1" aria-live="polite">
        当前：{isDark ? '深色' : '浅色'}渲染
        · 模式：{mode === 'light' ? '浅色' : mode === 'dark' ? '深色' : '跟随系统'}
        · 配色：{PALETTES.find((p) => p.key === activePalette)?.name ?? '默认绿'}
        · 字号：{FONT_SIZES.find((f) => f.key === activeFontScale)?.label ?? '标准'}
        · 圆角：{RADIUS_SIZES.find(r => r.key === activeRadiusScale)?.label ?? '标准'}
        · 过渡：{TRANSITIONS.find(t => t.t === transitionType)?.label ?? transitionType}
        · 无障碍：{A11Y_MODES.find((m) => m.key === accessibilityMode)?.label ?? '标准'}
        · 减少动画：{motionPreferences.reducedMotion ? '开启' : '关闭'}
      </p>
    </div>
  );
};

export default ThemePanel;
