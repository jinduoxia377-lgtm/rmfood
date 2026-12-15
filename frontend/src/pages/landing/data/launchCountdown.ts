/**
 * Launch Countdown — 数据配置
 *
 * v3 优化：
 *   - CTA 文案从"第一时间通知"改为"免费注册体验"，与 /login 目标一致
 *   - 副标题增加具体价值主张
 *   - 增加"上线后自动失效"的稀缺性说明
 */
const C = 'pages.landing.countdown';

export const LAUNCH_CONFIG = {
  /** 是否启用，设为 false 后整个模块不渲染 */
  enabled: true,

  /** 固定上线日期锚点（ISO 格式，全用户统一）
   *  2026-12-01 = 下一发布里程碑（需产品负责人最终确认；原 2026-11-01 已过期） */
  anchorDate: '2026-12-01T00:00:00+08:00',

  /** 主标题 i18n 键 */
  titleKey: `${C}.title`,

  /** 副标题 i18n 键 */
  subtitleKey: `${C}.subtitle`,

  /** CTA 按钮文案 i18n 键 */
  ctaLabelKey: `${C}.cta`,

  /** CTA 跳转地址 */
  ctaHref: '/login',

  /** 底部小字 i18n 键（已删除虚假"限量500/已开放327"；名额以真实申请为准） */
  footnoteKey: `${C}.footnote`,

  /** 倒计时单位标签 i18n 键 */
  unitDayKey: `${C}.day`,
  unitHourKey: `${C}.hour`,
  unitMinuteKey: `${C}.minute`,
  unitSecondKey: `${C}.second`,
} as const;