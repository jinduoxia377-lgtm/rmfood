/**
 * 首页 i18n key 注册断言：导入编译后的三语 resources，验证 HomePage / HomeSEO
 * 实际调用的 pages.home.* key 在三语中均存在且为字符串（非 undefined）。
 *
 * 资源树：translation.pages.home.<group>...（home 合并进 pages.home）。
 * 组件 t() 默认 ns=translation，i18next 查 resources[lng].translation.<key>。
 */
import { describe, it, expect } from 'vitest'
import zhCN from '@/i18n/zh-CN'
import enUS from '@/i18n/en-US'
import deDE from '@/i18n/de-DE'

const trees: Record<string, any> = { 'zh-CN': zhCN, 'en-US': enUS, 'de-DE': deDE }

// HomePage.tsx + HomeSEO.tsx 实际调用的 t() 路径（去掉 pages.home 前缀后的组/键）
const keys = [
  'translation.pages.home.nav.ariaNav',
  'translation.pages.home.nav.ariaBrand',
  'translation.pages.home.nav.links.about',
  'translation.pages.home.nav.links.platform',
  'translation.pages.home.nav.links.innovation',
  'translation.pages.home.nav.links.data',
  'translation.pages.home.nav.links.stories',
  'translation.pages.home.nav.promotion',
  'translation.pages.home.nav.enterPlatform',
  'translation.pages.home.nav.menuOpen',
  'translation.pages.home.nav.menuClose',
  'translation.pages.home.brand.name',
  'translation.pages.home.brand.slogan',
  'translation.pages.home.brand.copyrightYear',
  'translation.pages.home.skipLink',
  'translation.pages.home.hero.eyebrow',
  'translation.pages.home.hero.titleLine1',
  'translation.pages.home.hero.titleLine2',
  'translation.pages.home.hero.subtitle',
  'translation.pages.home.hero.ctaPrimary',
  'translation.pages.home.hero.ctaSecondary',
  'translation.pages.home.about.eyebrow',
  'translation.pages.home.about.title',
  'translation.pages.home.about.lead',
  'translation.pages.home.about.badges.evidence',
  'translation.pages.home.about.badges.quantified',
  'translation.pages.home.about.badges.compliant',
  'translation.pages.home.pillars.eyebrow',
  'translation.pages.home.pillars.title',
  'translation.pages.home.pillars.items.0.title',
  'translation.pages.home.pillars.items.3.desc',
  'translation.pages.home.innovation.eyebrow',
  'translation.pages.home.innovation.title',
  'translation.pages.home.innovation.lead',
  'translation.pages.home.innovation.pipeline.design',
  'translation.pages.home.innovation.pipeline.report',
  'translation.pages.home.innovation.algorithmsHeading',
  'translation.pages.home.innovation.algorithms.0',
  'translation.pages.home.innovation.algorithms.6',
  'translation.pages.home.dataAssets.eyebrow',
  'translation.pages.home.dataAssets.title',
  'translation.pages.home.dataAssets.lead',
  'translation.pages.home.dataAssets.items.0.value',
  'translation.pages.home.dataAssets.items.0.unit',
  'translation.pages.home.dataAssets.items.5.desc',
  'translation.pages.home.stories.eyebrow',
  'translation.pages.home.stories.title',
  'translation.pages.home.stories.items.0.tag',
  'translation.pages.home.stories.items.2.desc',
  'translation.pages.home.stories.empty',
  'translation.pages.home.collaborate.title',
  'translation.pages.home.collaborate.paragraph',
  'translation.pages.home.collaborate.enterPlatform',
  'translation.pages.home.collaborate.form.note',
  'translation.pages.home.collaborate.form.nameLabel',
  'translation.pages.home.collaborate.form.namePlaceholder',
  'translation.pages.home.collaborate.form.emailLabel',
  'translation.pages.home.collaborate.form.emailPlaceholder',
  'translation.pages.home.collaborate.form.orgLabel',
  'translation.pages.home.collaborate.form.phoneLabel',
  'translation.pages.home.collaborate.form.inquiryTypeLabel',
  'translation.pages.home.collaborate.form.inquiryTypeOptions.research',
  'translation.pages.home.collaborate.form.inquiryTypeOptions.partnership',
  'translation.pages.home.collaborate.form.inquiryTypeOptions.data',
  'translation.pages.home.collaborate.form.inquiryTypeOptions.other',
  'translation.pages.home.collaborate.form.messageLabel',
  'translation.pages.home.collaborate.form.messagePlaceholder',
  'translation.pages.home.collaborate.form.consent',
  'translation.pages.home.collaborate.form.submit',
  'translation.pages.home.collaborate.form.submitting',
  'translation.pages.home.collaborate.form.success',
  'translation.pages.home.collaborate.form.errorRateLimited',
  'translation.pages.home.collaborate.form.errorRateLimitedRetry',
  'translation.pages.home.collaborate.form.errorDuplicate',
  'translation.pages.home.collaborate.form.errorGeneric',
  'translation.pages.home.collaborate.form.secondaryEmail',
  'translation.pages.home.collaborate.form.validation.nameRequired',
  'translation.pages.home.collaborate.form.validation.emailRequired',
  'translation.pages.home.collaborate.form.validation.emailInvalid',
  'translation.pages.home.collaborate.form.validation.messageRequired',
  'translation.pages.home.collaborate.form.validation.consentRequired',
  'translation.pages.home.footer.ariaFooter',
  'translation.pages.home.footer.contactTitle',
  'translation.pages.home.footer.address',
  'translation.pages.home.footer.disclaimer',
  'translation.pages.home.footer.columns.platform.title',
  'translation.pages.home.footer.columns.platform.links.landing',
  'translation.pages.home.footer.columns.resources.links.api',
  'translation.pages.home.footer.columns.company.links.terms',
  'translation.pages.home.seo.title',
  'translation.pages.home.seo.description',
  'translation.pages.home.seo.keywords',
  'translation.pages.home.seo.siteName',
  'translation.pages.home.seo.ogImageAlt',
  'translation.pages.home.seo.orgDescription',
  'translation.pages.home.seo.websiteDescription',
  'translation.pages.home.seo.appName',
  'translation.pages.home.seo.appDescription',
  'translation.pages.home.seo.featureList.0',
  'translation.pages.home.seo.featureList.4',
]

function get(obj: any, path: string) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

// 抽出每个语言树的 pages.home 子树，做全量结构（数组长度）一致性校验
function homeSubtree(tree: any) {
  return get(tree, 'translation.pages.home')
}

// 需要三语数组长度一致的路径（ HomePage 按下标取值）
const arrayPaths = [
  'pillars.items',
  'innovation.algorithms',
  'dataAssets.items',
  'stories.items',
  'seo.featureList',
]

describe('首页 i18n key 真实注册验证', () => {
  for (const lang of Object.keys(trees)) {
    it(`${lang}: 所有 pages.home.* key 均已注册为字符串（非 undefined）`, () => {
      for (const key of keys) {
        const val = get(trees[lang], key)
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
      }
    })
  }

  it('三语 pages.home 数组长度一致（按下标取值不会越界）', () => {
    const ref = homeSubtree(trees['zh-CN'])
    for (const lang of ['en-US', 'de-DE']) {
      const sub = homeSubtree(trees[lang])
      for (const arrPath of arrayPaths) {
        const refArr = get(ref, arrPath)
        const arr = get(sub, arrPath)
        expect(Array.isArray(arr), `${lang} ${arrPath} 非数组`).toBe(true)
        expect(arr.length, `${lang} ${arrPath} 长度不一致`).toBe(refArr.length)
      }
    }
  })
})
