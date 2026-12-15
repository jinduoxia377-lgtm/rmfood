/**
 * number — 数字本地化格式化（全站唯一实现）
 *
 * 背景：以下四处各自实现了一遍 `n.toLocaleString('en-US')`
 *   pages/home/useHomeKpis.ts、pages/home/aboutData.ts、
 *   pages/home/aboutPlatformApi.ts、pages/home/peptideExplorerApi.ts
 * 硬编码 'en-US' 的后果在德语页显形：同一张卡片，
 *   接口在线时实时值 →「11,660」（逗号）
 *   接口超时后静态兜底（i18n 文案里已按 de-DE 写好）→「11.660」（点）
 * 同一屏两套分隔符，取决于网络是否超时 —— 这是肉眼可见的不一致，
 * 也违反「后端只回数字、格式化统一在前端」的项目纪律。
 *
 * 因此：所有数字一律经此模块格式化，locale 取当前 i18n 语言。
 * 不引入任何依赖，Intl 为浏览器内建。
 */
import i18n from '@/i18n';

/** 当前语言；拿不到时退回 zh-CN（与 index.html 的默认 lang 一致）。 */
function currentLocale(): string {
  return i18n.language || 'zh-CN';
}

/**
 * 格式化数字（千分位、小数点等一律按当前语言）。
 * 任何异常（老浏览器不支持某 locale）都退回进制的安全默认值，绝不 throw ——
 * 调用方多在渲染路径上，格式化失败不能炸掉整块 UI。
 */
export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(currentLocale(), options).format(n);
  } catch {
    return n.toLocaleString('en-US', options);
  }
}

/**
 * 固定小数位格式化。
 * 用于 OB%、平均活性值这类需要「一位小数」的指标：
 * 德语小数点是逗号（12,4），toFixed 恒为点（12.4），故不能直接用 toFixed。
 */
export function formatFixed(n: number, digits = 1): string {
  return formatNumber(n, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
