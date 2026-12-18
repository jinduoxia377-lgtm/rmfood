/**
 * 认证页 i18n key 注册断言。
 *
 * 背景（2026-12）：登录 / 找回密码 / 重置密码三页此前约 100 条文案硬编码中文
 * （RHINE_*_CONFIG.messages + socialLogin.label + passwordStrength.levels +
 * JSX 内联字符串），en-US / de-DE 下整页回退中文；移动端品牌面板不渲染，
 * 等于零覆盖。现全部迁至 pages.auth.*，由 @/i18n/useAuthMessages 消费。
 *
 * 关键点：i18next 缺键时会**静默回退**到 fallbackLng(zh-CN)，页面不会报错，
 * 只是又变回中文。所以必须有断言把「键是否真的注册」钉死。
 */
import { describe, it, expect } from 'vitest'
import zhCN from '@/i18n/zh-CN'
import enUS from '@/i18n/en-US'
import deDE from '@/i18n/de-DE'
import {
  AUTH_SCOPE_KEYS,
  AUTH_COMMON_KEYS,
  AUTH_INTERPOLATED_KEYS,
  AUTH_SOCIAL_KEYS,
} from '@/i18n/useAuthMessages'

const trees: Record<string, any> = { 'zh-CN': zhCN, 'en-US': enUS, 'de-DE': deDE }
const LANGS = Object.keys(trees)

function get(obj: any, path: string) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj)
}

/** 叶子键清单（数组视为叶子，便于比较长度/内容） */
function leaf(o: any, p = ''): string[] {
  if (o == null || typeof o !== 'object' || Array.isArray(o)) return [p]
  return Object.keys(o).sort().flatMap(k => leaf(o[k], p ? `${p}.${k}` : k))
}

const PILLAR_KEYS = ['genomics', 'proteomics', 'ai'] as const

describe('认证页品牌面板 i18n key 注册验证', () => {
  const brandKeys = [
    'translation.pages.auth.brand.ariaLabel',
    'translation.pages.auth.brand.tagline',
    'translation.pages.auth.brand.headline',
    ...PILLAR_KEYS.flatMap(k => [
      `translation.pages.auth.brand.pillars.${k}.title`,
      `translation.pages.auth.brand.pillars.${k}.subtitle`,
      `translation.pages.auth.brand.pillars.${k}.description`,
    ]),
  ]

  for (const lang of LANGS) {
    it(`${lang}: pages.auth.brand.* 全部为字符串`, () => {
      for (const key of brandKeys) {
        const val = get(trees[lang], key)
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
      }
    })
  }

  it('pillars 顺序固定为 genomics/proteomics/ai（组件按 key 映射图标）', () => {
    for (const lang of LANGS) {
      const pillars = get(trees[lang], 'translation.pages.auth.brand.pillars')
      expect(Object.keys(pillars), `${lang} pillars key 集合/顺序异常`).toEqual([
        ...PILLAR_KEYS,
      ])
    }
  })
})

describe('认证页表单文案 i18n key 注册验证', () => {
  for (const lang of LANGS) {
    it(`${lang}: common + login + forgot + reset 全部为字符串`, () => {
      for (const k of AUTH_COMMON_KEYS) {
        const key = `translation.pages.auth.common.${k}`
        const val = get(trees[lang], key)
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
      }
      for (const scope of Object.keys(AUTH_SCOPE_KEYS) as (keyof typeof AUTH_SCOPE_KEYS)[]) {
        for (const k of AUTH_SCOPE_KEYS[scope]) {
          const key = `translation.pages.auth.${scope}.${k}`
          const val = get(trees[lang], key)
          expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
          expect(typeof val, `${lang} key 非字符串: ${key}`).toBe('string')
        }
      }
      for (const k of AUTH_SOCIAL_KEYS) {
        const key = `translation.pages.auth.login.social.${k}`
        expect(get(trees[lang], key), `${lang} 缺 key: ${key}`).toBeTruthy()
      }
    })
  }

  it('三语 pages.auth.* 键集完全一致（除数组内容）', () => {
    const ref = leaf(get(trees['zh-CN'], 'translation.pages.auth'))
    for (const lang of ['en-US', 'de-DE']) {
      expect(leaf(get(trees[lang], 'translation.pages.auth')), `${lang} 键集漂移`).toEqual(ref)
    }
  })

  it('密码强度档位为 5 条且三语等长', () => {
    for (const lang of LANGS) {
      const lv = get(trees[lang], 'translation.pages.auth.strength.levels')
      expect(Array.isArray(lv), `${lang} strength.levels 不是数组`).toBe(true)
      expect(lv).toHaveLength(5)
      for (const v of lv) expect(typeof v).toBe('string')
    }
  })

  it('带插值的键三语均含对应占位符', () => {
    const expectVars: Record<string, string[]> = {
      'pages.auth.login.retryIn': ['seconds'],
      'pages.auth.login.retrySuffix': ['seconds'],
      'pages.auth.login.retryAria': ['seconds'],
      'pages.auth.login.twoFactorTitleWithUser': ['username'],
      'pages.auth.forgot.resendIn': ['seconds'],
    }
    // AUTH_INTERPOLATED_KEYS 与上面的期望表必须同步，否则漏检
    expect([...AUTH_INTERPOLATED_KEYS].sort()).toEqual(Object.keys(expectVars).sort())

    for (const lang of LANGS) {
      for (const [key, vars] of Object.entries(expectVars)) {
        const val = get(trees[lang], `translation.${key}`) as string
        expect(val, `${lang} 缺 key: ${key}`).toBeTruthy()
        for (const v of vars) {
          expect(val, `${lang} 的 ${key} 缺占位符 {{${v}}}`).toContain(`{{${v}}}`)
        }
      }
    }
  })
})
