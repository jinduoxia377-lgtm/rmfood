/**
 * 页脚 i18n key 注册断言：验证 SiteFooter（marketing / info / bare 三变体）与
 * constants/footerNav.ts 实际消费的 key，在三语中均存在且为字符串。
 *
 * 为什么需要这个测试（2026-12 审计）：
 *   i18n.ts 配置了 fallbackLng: ['zh-CN', 'en-US']，任一语言漏键时
 *   i18next 会静默回退中文 —— 页脚在 en-US / de-DE 下渲染出中文文案却
 *   不报任何错。此前 __tests__ 只覆盖 pages.home.* 与 formula.*，
 *   common.footer.* 与 nav.platformName 完全没有注册兜底。
 *
 * 资源树：translation.<namespace>...（i18next 默认 ns=translation）。
 */
import { describe, it, expect } from 'vitest'
import zhCN from '@/i18n/zh-CN'
import enUS from '@/i18n/en-US'
import deDE from '@/i18n/de-DE'

const trees: Record<string, any> = { 'zh-CN': zhCN, 'en-US': enUS, 'de-DE': deDE }

function get(obj: any, path: string) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

/**
 * SiteFooter.tsx / footerNav.ts 实际调用的 t() 路径。
 * 新增页脚文案键时必须同步补进本清单，否则新键漏三语也无人发现。
 */
const keys = [
  // ── bare 变体（/dashboard 等应用壳，SiteFooter.tsx:333）──
  'translation.common.footer.ariaLabelBare',
  'translation.nav.platformName',
  'translation.common.footer.copyright.line',
  'translation.common.footer.copyright.companyFullName',

  // ── marketing / info 变体共用的地标标签 ──
  'translation.common.footer.ariaLabel',

  // ── 题跋（Colophon）品牌陈述 ──
  'translation.common.footer.brandDescription',

  // ── 品牌块联系方式 ──
  'translation.common.footer.contact.address',
  'translation.common.footer.social.github',

  // ── 三列导航（footerNav.ts 的 labelKey，与 pages.home.nav.links.* 同源）──
  'translation.common.footer.nav.productTitle',
  'translation.common.footer.nav.resourcesTitle',
  'translation.common.footer.nav.companyTitle',
  'translation.common.footer.nav.docs',
  'translation.common.footer.nav.api',
  'translation.common.footer.nav.faqs',
  'translation.common.footer.nav.about',
  'translation.common.footer.nav.careers',
  'translation.common.footer.nav.privacy',
  'translation.common.footer.nav.terms',
  // 产品列 4 项复用顶栏键（footerNav.ts 注释：与 HomeChrome 同键同序）
  'translation.pages.home.nav.links.platform',
  'translation.pages.home.nav.links.innovation',
  'translation.pages.home.nav.links.data',
  'translation.pages.home.nav.links.stories',
  // 公司列 /about-platform 复用顶栏键
  'translation.pages.home.nav.links.about',

  // ── 认证标识带（仅 marketing dark，CERT_SIGNALS）──
  'translation.common.footer.certifications.iso27001.name',
  'translation.common.footer.certifications.iso27001.desc',
  'translation.common.footer.certifications.soc2.name',
  'translation.common.footer.certifications.soc2.desc',
  'translation.common.footer.certifications.class3.name',
  'translation.common.footer.certifications.class3.desc',
  'translation.common.footer.certifications.pipl.name',
  'translation.common.footer.certifications.pipl.desc',
  'translation.common.footer.certifications.disclaimer',

  // ── 底部合规区（ComplianceNotice + CopyrightRow）──
  'translation.common.footer.audienceNotice',
  'translation.common.footer.disclaimer',
  'translation.common.footer.copyright.icpLabel',
  'translation.common.footer.copyright.businessLicense',
  // 登录 / 找回 / 重置密码页左栏品牌面板共用（useCopyrightTextWithRights）
  'translation.common.footer.copyright.lineWithRights',
  'translation.common.footer.copyright.allRightsReserved',
]

/** 收集子树全部叶子路径（用于三语结构对齐，防单边加/删键漂移） */
function leafPaths(obj: any, prefix = ''): string[] {
  if (obj == null || typeof obj !== 'object') return [prefix]
  if (Array.isArray(obj)) return [prefix]
  return Object.keys(obj)
    .sort()
    .flatMap(k => leafPaths(obj[k], prefix ? `${prefix}.${k}` : k))
}

describe('页脚 i18n key 真实注册验证', () => {
  for (const lang of Object.keys(trees)) {
    it(`${lang}: 所有页脚消费的 key 均已注册为字符串（非 undefined）`, () => {
      for (const key of keys) {
        const val = get(trees[lang], key)
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
      }
    })
  }

  it('三语 common.footer 子树键集完全一致（防单边加键后静默回退中文）', () => {
    const ref = leafPaths(get(trees['zh-CN'], 'translation.common.footer'))
    for (const lang of ['en-US', 'de-DE']) {
      const sub = leafPaths(get(trees[lang], 'translation.common.footer'))
      expect(sub, `${lang} common.footer 键集与 zh-CN 不一致`).toEqual(ref)
    }
  })

  it('三语 nav.platformName 与 pages.home.nav.links.* 均已注册', () => {
    for (const lang of Object.keys(trees)) {
      const platformName = get(trees[lang], 'translation.nav.platformName')
      expect(typeof platformName, `${lang} nav.platformName 缺失`).toBe('string')
      // 页脚 bare 左行在 360px 视口下可用 336px（13px 字号）。
      // 超过 44 字符时 "RMFOOD · " 前缀会把它挤成两行，破坏单行身份行。
      expect(
        (platformName as string).length,
        `${lang} nav.platformName 过长（${(platformName as string).length} 字符），会撑破页脚单行`,
      ).toBeLessThanOrEqual(44)
    }
  })
})
