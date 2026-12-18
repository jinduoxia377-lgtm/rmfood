/**
 * useAuthMessages — 认证页文案的 i18n 适配层
 *
 * ── 为什么不是直接改 100 处 JSX ──
 * 三个认证页此前都是 `const msg = RHINE_*_CONFIG.messages`，渲染树里有 ~100 处
 * `msg.xxx`。把文案迁 i18n 时若逐处替换成 `t('pages.auth.login.xxx')`，等于
 * 一次性重写三个大文件，回归风险远高于收益。
 * 本 hook 返回**与旧 messages 对象同形**的只读对象（键名一一对应），因此页面里
 *   `const msg = RHINE_LOGIN_CONFIG.messages` → `const msg = useAuthMessages('login')`
 * 一行即可切换，渲染树零改动。唯一例外是带插值的键（旧实现用 .replace），
 * 改为函数形式。
 *
 * ── 单一事实来源 ──
 * 每个 scope 的键清单只有一份（下面的 *_KEYS 常量），同时用于
 *   ① 生成 TS 类型；② 运行时构造对象。
 * 测试（i18n/__tests__/authKeyRegistration.test.ts）直接消费这些常量，断言三语
 * 全部注册 —— 缺键时 i18next 会静默回退到 fallbackLng(zh-CN)，没有断言就永远
 * 发现不了「德语页面出现中文」这类回归。
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

export type AuthScope = 'login' | 'forgot' | 'reset'

/* ── 三页共用键 ── */
const COMMON_KEYS = [
  /* 移动端品牌条的唯一 h1 文案。品牌名属专有名词但**随语言切换**：
     zh 用「莱茵分子」，en/de 用「Rhine Molecular」—— 桌面品牌面板是
     中英双语锁定组合（name + nameEn 叠排），移动端只有一行，不能直接
     复用中文名，否则 en/de 用户的页面顶部会出现中文。 */
  'brandName',
  'securityNote',
  'privacyPolicy',
  'termsOfService',
  'showPassword',
  'hidePassword',
  'showConfirmPassword',
  'hideConfirmPassword',
] as const

/* ── 各页专属键 ── */
const LOGIN_KEYS = [
  'skipLink',
  'mainAriaLabel',
  'formAriaLabel',
  'welcome',
  'prompt',
  'usernameLabel',
  'passwordLabel',
  'usernamePlaceholder',
  'passwordPlaceholder',
  'loginButton',
  'loggingIn',
  'loginSuccess',
  'errorAuth',
  'errorRateLimit',
  'errorNetwork',
  'rememberMe',
  'rememberAriaOn',
  'rememberAriaOff',
  'forgotPassword',
  'orContinueWith',
  'errorUsernameEmpty',
  'errorUsernameShort',
  'errorPasswordEmpty',
  'errorPasswordShort',
  'capsLock',
  'twoFactorTitle',
  'twoFactorPlaceholder',
  'twoFactorEmpty',
  'twoFactorSuccess',
  'twoFactorInvalid',
  'backToPassword',
] as const

const FORGOT_KEYS = [
  'skipLink',
  'mainAriaLabel',
  'formAriaLabel',
  'title',
  'subtitle',
  'emailLabel',
  'emailPlaceholder',
  'submitButton',
  'sending',
  'successTitle',
  'successBody',
  'resend',
  'errorEmpty',
  'errorInvalid',
  'errorSend',
  'backToLogin',
] as const

const RESET_KEYS = [
  'skipLink',
  'mainAriaLabel',
  'formAriaLabel',
  'title',
  'subtitle',
  'passwordLabel',
  'passwordPlaceholder',
  'confirmLabel',
  'confirmPlaceholder',
  'submitButton',
  'submitting',
  'successTitle',
  'successBody',
  'goLogin',
  'invalidTokenTitle',
  'invalidTokenBody',
  'reapply',
  'backToLogin',
  'errorEmptyPw',
  'errorShortPw',
  'errorComplexPw',
  'errorEmptyConfirm',
  'errorMismatch',
  'errorInvalidToken',
  'errorUserNotFound',
  'errorConcurrent',
  'errorNetwork',
] as const

/** 供测试断言用的键清单（含参数化键，参数化键需带占位符校验） */
export const AUTH_SCOPE_KEYS: Record<AuthScope, readonly string[]> = {
  login: LOGIN_KEYS,
  forgot: FORGOT_KEYS,
  reset: RESET_KEYS,
}
export const AUTH_COMMON_KEYS = COMMON_KEYS

/** 带插值的键 —— 测试需额外断言占位符存在 */
export const AUTH_INTERPOLATED_KEYS = [
  'pages.auth.login.retryIn',
  'pages.auth.login.retrySuffix',
  'pages.auth.login.retryAria',
  'pages.auth.login.twoFactorTitleWithUser',
  'pages.auth.forgot.resendIn',
] as const

export type SocialProviderKey = 'wechat' | 'qq' | 'github'
export const AUTH_SOCIAL_KEYS = [
  'wechat',
  'qq',
  'github',
  'wechatLoading',
  'qqLoading',
  'githubLoading',
] as const

type Common = Record<(typeof COMMON_KEYS)[number], string>

export type LoginMessages = Common &
  Record<(typeof LOGIN_KEYS)[number], string> & {
    /** 「请 N 秒后重试」按钮文案（限频冷却） */
    retryIn: (seconds: number) => string
    /** 冷却秒数的视觉后缀（中文用全角括号，西文用半角） */
    retrySuffix: (seconds: number) => string
    /** 同上，aria-label 版本（含单位词） */
    retryAria: (seconds: number) => string
    /** 带用户名的两步验证标题 */
    twoFactorTitleWithUser: (username: string) => string
    /** 社交登录按钮可见文案 */
    socialLabel: (provider: SocialProviderKey) => string
    /** 社交登录进行中的 aria-label */
    socialAriaLoading: (provider: SocialProviderKey) => string
  }

export type ForgotMessages = Common &
  Record<(typeof FORGOT_KEYS)[number], string> & {
    /** 「请 N 秒后重新发送」 */
    resendIn: (seconds: number) => string
  }

export type ResetMessages = Common &
  Record<(typeof RESET_KEYS)[number], string> & {
    /** 密码强度 5 档文案 */
    strengthLevels: string[]
  }

interface AuthMessageMap {
  login: LoginMessages
  forgot: ForgotMessages
  reset: ResetMessages
}

export function useAuthMessages<K extends AuthScope>(scope: K): AuthMessageMap[K] {
  const { t, i18n } = useTranslation()

  return useMemo(() => {
    const base: Record<string, unknown> = {}
    for (const k of COMMON_KEYS) base[k] = t(`pages.auth.common.${k}`)

    if (scope === 'login') {
      for (const k of LOGIN_KEYS) base[k] = t(`pages.auth.login.${k}`)
      base.retryIn = (s: number) => t('pages.auth.login.retryIn', { seconds: s })
      base.retrySuffix = (s: number) => t('pages.auth.login.retrySuffix', { seconds: s })
      base.retryAria = (s: number) => t('pages.auth.login.retryAria', { seconds: s })
      base.twoFactorTitleWithUser = (u: string) =>
        t('pages.auth.login.twoFactorTitleWithUser', { username: u })
      base.socialLabel = (p: SocialProviderKey) => t(`pages.auth.login.social.${p}`)
      base.socialAriaLoading = (p: SocialProviderKey) =>
        t(`pages.auth.login.social.${p}Loading`)
    } else if (scope === 'forgot') {
      for (const k of FORGOT_KEYS) base[k] = t(`pages.auth.forgot.${k}`)
      base.resendIn = (s: number) => t('pages.auth.forgot.resendIn', { seconds: s })
    } else {
      for (const k of RESET_KEYS) base[k] = t(`pages.auth.reset.${k}`)
      base.strengthLevels = t('pages.auth.strength.levels', {
        returnObjects: true,
      }) as string[]
    }

    return base as AuthMessageMap[K]
    // i18n.resolvedLanguage 变更时 t 的引用可能不变，显式纳入依赖确保切语言重算
  }, [t, scope, i18n.resolvedLanguage])
}
