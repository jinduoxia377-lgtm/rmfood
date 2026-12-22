// Minimal i18n setup
import i18n from 'i18next'
import type { Resource } from 'i18next'
import { initReactI18next } from 'react-i18next'
/**
 * 阶段 1-1：语言包按语言懒加载。
 *
 * 改前：zh-CN / en-US / de-DE 三包全部静态导入，构建后 i18n 占 entry chunk
 * 457.6 KB gzip（64%）。也就是说，一个中文访客为了看中文首页，要先下载
 * 一整套英文和德文文案。
 *
 * 改后：中文包静态导入（默认语言 + fallbackLng，中文访客零额外往返），
 * 英/德改为动态 import，只有需要时才加载。
 *
 * ⚠️ 不要为了省事把中文也改成动态导入：那会给默认路径新增一次 chunk 往返，
 * 与「减少首屏字节」的目标相抵。
 *
 * ⚠️ 两条踩过的坑，别改回去：
 *  1. `init()` 只能用中文调一次。曾尝试「init 时直接带 en/de 资源」，结果
 *     单例在 /en /de 上永久悬挂（init 的 Promise 永不 resolve，changeLanguage
 *     也一起卡死），而同样参数的全新 createInstance() 却正常 —— 说明问题不在
 *     参数而在单例状态。现在统一「先 init 中文，再 addResourceBundle + 切换」。
 *  2. init 必须幂等。开发期 HMR / 多入口重复求值本文件时，会对着同一个
 *     i18next 单例再 init 一次，把它卡成永久未初始化态。用 Symbol.for 在
 *     单例上打标，第二次求值直接复用第一次的结果。
 */
import zhCN from './i18n/zh-CN/index'
// 语言前缀权威（zh 无前缀 / en / de），路径判定与 URL 生成共用这一处
import { localeFromPath } from './i18n/localePrefixes'

type LangCode = 'zh-CN' | 'en-US' | 'de-DE'
type Bundle = { translation: unknown }

/**
 * i18next 的 Resource 要求 translation 是 ResourceKey（递归的 string 映射），
 * 而语言包模块的 default 是 `{ translation: Record<string, unknown> }` ——
 * 形状一致，只是类型上无法自动收敛。这里是唯一需要断言的地方。
 */
function asResource(map: Partial<Record<LangCode, Bundle>>): Resource {
  return map as unknown as Resource
}

/** 把 'en' / 'en-US' / 'de' / 'zh' 之类一律归到三个受支持语言码。 */
function baseLang(lng: string | null | undefined): LangCode {
  const l = (lng || '').toLowerCase()
  if (l.startsWith('de')) return 'de-DE'
  if (l.startsWith('en')) return 'en-US'
  return 'zh-CN'
}

const LAZY_LOADERS: Record<'en-US' | 'de-DE', () => Promise<{ default: Bundle }>> = {
  'en-US': () => import('./i18n/en-US/index'),
  'de-DE': () => import('./i18n/de-DE/index'),
}

/** 已加载的语言包（含静态的中文）。也用于保证 ensureLanguage 幂等。 */
const loaded: Partial<Record<LangCode, Bundle>> = { 'zh-CN': zhCN }

/**
 * 按需把某语言补进 i18next。幂等：已加载则立即返回。
 * 必须在 init 完成之后调用（init 之前没有 store，addResourceBundle 无效）。
 */
async function ensureLanguage(lng: string): Promise<void> {
  const code = baseLang(lng)
  if (loaded[code]) return
  const loader = LAZY_LOADERS[code as 'en-US' | 'de-DE']
  if (!loader) return
  const mod = await loader()
  loaded[code] = mod.default
  i18n.addResourceBundle(code, 'translation', mod.default.translation, true, true)
}

// 从 localStorage 恢复上次选择的语言（与 features/i18n 的持久化键保持一致），
// 使 /settings 语言模块的选择在应用启动时真实生效。
const savedLanguage =
  typeof window !== 'undefined' ? localStorage.getItem('rmfood-language') : null

// 语言路径权威：/en、/de 是 hreflang 声明的独立语言 URL（GEO），其语义是
// 「此 URL 即此语言」。因此初始语言优先取 URL 路径前缀，其次才是 localStorage。
// 这样真人访客打开 /en 会全程英文，不会因 localStorage=zh 被重渲染成中文。
// 前缀规则不在本地维护，统一来自 i18n/localePrefixes（三种语言的唯一权威）。
function langFromPath(): string | null {
  if (typeof window === 'undefined') return null
  return localeFromPath(window.location.pathname)
}
const initialBase = baseLang(langFromPath() || savedLanguage || 'zh-CN')

const BASE_OPTIONS = {
  fallbackLng: ['zh-CN', 'en-US'],
  supportedLngs: ['zh-CN', 'en-US', 'de-DE'],
  interpolation: { escapeValue: false },
  /* load: 'currentOnly' —— 不让 i18next 从 'en-US' 派生出 'en'、从 'zh-CN' 派生出 'zh'。
     派生语言没有对应的资源包，会被塞进 toLoad 交给 backendConnector；
     本项目没有 backend，于是那个加载回调永远不来，init/changeLanguage 一起悬挂。 */
  load: 'currentOnly',
} as const

/** init 完成后的收尾：同步 <html lang>、注册持久化监听。 */
function afterInit(): void {
  // 初始化后立即同步 <html lang>：i18next 在 init 时针对初始 lng 触发的
  // languageChanged 事件早于下方监听注册，若不显式同步一次，
  // 从 localStorage 恢复的非中文语言会导致 <html lang> 与实际语言不一致。
  if (typeof document !== 'undefined') {
    document.documentElement.lang = i18n.language || initialBase
  }

  // 语言变更时持久化到 localStorage 并同步 <html lang>，保证全站切换真实生效
  i18n.on('languageChanged', (lng) => {
    try {
      localStorage.setItem('rmfood-language', lng)
      document.documentElement.lang = lng
    } catch {
      /* 忽略持久化失败（隐私模式等） */
    }
  })
}

/**
 * i18n 就绪信号。
 *
 * 中文（默认语言）走同步路径 —— init 在模块求值时就完成，Promise 立即 resolve，
 * 因此默认路径不新增任何往返，既有测试里「import 后立刻断言中文」的写法也不受影响。
 * 英/德才需要先等 chunk：加载包 → addResourceBundle → changeLanguage。
 */
const BOOTSTRAP_KEY = Symbol.for('rmfood.i18n.bootstrap')
interface Bootstrap {
  ready: Promise<void>
}

/* 原生 changeLanguage 必须在包装之前取出：
   bootstrap 内部那次切换要用它，否则会 await 自己造成死锁。 */
const nativeChangeLanguage = i18n.changeLanguage.bind(i18n)

function bootstrap(): Bootstrap {
  const holder = i18n as unknown as Record<symbol, Bootstrap | undefined>
  const existing = holder[BOOTSTRAP_KEY]
  if (existing) return existing

  // 先只 init 中文：资源永远齐备，不存在 toLoad 落空而悬挂的可能。
  void i18n
    .use(initReactI18next)
    .init({ lng: 'zh-CN', ...BASE_OPTIONS, resources: asResource({ 'zh-CN': zhCN }) })
  afterInit()

  const ready: Promise<void> =
    initialBase === 'zh-CN'
      ? Promise.resolve()
      : (async () => {
          await ensureLanguage(initialBase)
          await nativeChangeLanguage(initialBase)
        })()

  const boot: Bootstrap = { ready }
  holder[BOOTSTRAP_KEY] = boot
  return boot
}

const boot = bootstrap()
const i18nReady = boot.ready

/**
 * 包一层 changeLanguage：先把目标语言包取回来，再真正切换。
 *
 * 为什么必须包：全仓有 156 处 `i18n.changeLanguage(...)`（含大量测试），
 * 它们都假定「await 完成后就能拿到该语言的文案」。没有这层，await 会提前
 * resolve，UI 与断言都会看到 key 字符串而不是译文。
 *
 * 注意：bootstrap 内部那次 changeLanguage 走的是 nativeChangeLanguage，
 * 不能走这里，否则会 await 自己造成死锁。
 */
type ChangeLanguageArgs = Parameters<typeof i18n.changeLanguage>
i18n.changeLanguage = ((...args: ChangeLanguageArgs) => {
  const [lng, callback] = args
  return (async () => {
    await i18nReady
    if (typeof lng === 'string') await ensureLanguage(lng)
    return nativeChangeLanguage(lng, callback)
  })() as ReturnType<typeof i18n.changeLanguage>
}) as typeof i18n.changeLanguage

export { i18nReady, ensureLanguage }
export default i18n
