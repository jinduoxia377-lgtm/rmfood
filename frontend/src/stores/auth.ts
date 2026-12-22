/**
 * 认证状态管理 (Zustand)
 * 管理用户登录态、认证状态
 *
 * 🔒 P0 安全修复:
 * - Token 现在通过 HttpOnly Cookie 存储（后端设置）
 * - 不再将 Token 持久化到 localStorage/sessionStorage
 * - Zustand store 仅管理用户信息和认证状态
 *
 * 🔒 竞态修复:
 * - 登录成功后必须先验证 Cookie 可用（getMe），再标记 isAuthenticated
 * - 启动时的静默检查只更新 user/isAuthenticated，不覆盖 isLoading
 * - 避免 setTimeout(0) 与登录流程产生状态竞争
 *
 * 🔇 降噪修复:
 * - 认证状态缓存到 sessionStorage（5 分钟 TTL），避免启动时重复请求 auth/me
 * - 缓存仅存非敏感用户档案（不含 token），符合 P0「不持久化 token」约束
 * - fetchUser 使用 _silent 请求：401 属预期态，不触发 token 刷新/重定向
 * - 并发 fetchUser 共享同一 in-flight promise，避免重复请求
 */
import { create } from 'zustand'
import type { User } from '@/types'
import { authApi } from '@/api/auth'
import { connectWebSocket, disconnectWebSocket } from '@/services/websocket'
import { logger } from '@/utils/safeLogger';
import { normalizeUser } from '@/utils/userNormalizer';
import api from '@/api/client'

// ═══════════════════════════════════════════
// 认证状态缓存 (sessionStorage, 5 分钟 TTL)
// 仅缓存非敏感用户档案（不含 token），符合 P0「不持久化 token」约束
// ═══════════════════════════════════════════
const AUTH_CACHE_KEY = 'rmfood_auth_cache_v1'
const AUTH_CACHE_TTL_MS = 5 * 60 * 1000

// /auth/me 后台认证检查的按请求超时（毫秒），覆盖启动静默检查与 fetchUser。
// 15000 = 全局默认 30000（env.ts getApiTimeout）的一半：既给冷启动
// （后端预热 / PG 建连 / 首次导入）留出余量，又避免后端病态延迟
// （治理期实测 20~80s）把首屏加载拖满 30s。
// 语义不变：超时仍按「瞬态故障」处理 —— 保留现有登录态、仅 logger.warn、
// isLoading 置 false，绝不因超时清缓存或重定向。
const AUTH_ME_TIMEOUT_MS = 15000

interface AuthCacheEntry {
  user: Record<string, unknown>
  ts: number
}

function readAuthCache(): Record<string, unknown> | null {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthCacheEntry
    if (!parsed?.user || typeof parsed.ts !== 'number') return null
    // 过期即清除，避免返回陈旧缓存
    if (Date.now() - parsed.ts > AUTH_CACHE_TTL_MS) {
      sessionStorage.removeItem(AUTH_CACHE_KEY)
      return null
    }
    return parsed.user
  } catch {
    // sessionStorage 不可用（隐私模式 / SSR）时静默降级为无缓存
    return null
  }
}

/**
 * 是否存在未过期的本地会话档案。
 *
 * 历史用途：首页（RootRoute）在 `isLoading` 期间判断"是否值得等 /auth/me"，
 * 以便把已登录用户重定向到 /dashboard 前不闪一下首页。
 * 2026-12 起 RootRoute 对任何身份都渲染 HomePage、不再重定向，也不再有这个
 * loading 闸门，因此本函数当前**没有调用方**；保留是为了不破坏既有导出契约。
 * 注意：档案来自 sessionStorage（按标签页），不含 token，不是鉴权依据。
 */
export function hasCachedSession(): boolean {
  return readAuthCache() !== null
}

function writeAuthCache(user: Record<string, unknown>): void {
  try {
    sessionStorage.setItem(AUTH_CACHE_KEY, JSON.stringify({ user, ts: Date.now() }))
  } catch { /* 忽略配额/隐私模式错误 */ }
}

function clearAuthCache(): void {
  try {
    sessionStorage.removeItem(AUTH_CACHE_KEY)
  } catch { /* 忽略 */ }
}

// ═══════════════════════════════════════════
// 启动同步水合 (A3/P1 修复)
// 在 store 创建前同步读取缓存，使首帧即可拿到 user（消除权限入口 pop-in 闪烁）。
// readAuthCache 自带 try/catch + TTL 校验，缺失/损坏/过期一律回退 null。
// normalizeUser 再包一层 try/catch：缓存结构异常时不抛出，仅降级为未登录。
// ═══════════════════════════════════════════
function bootstrapUserFromCache(): User | null {
  const cached = readAuthCache()
  if (!cached) return null
  try {
    return normalizeUser(cached)
  } catch {
    return null
  }
}

// 模块加载时执行一次：首帧同步可用
const initialUser = bootstrapUserFromCache()

// ═══════════════════════════════════════════
// 并发去重：共享同一 in-flight promise
// 多个组件同时调用 fetchUser 时只发一个网络请求
// ═══════════════════════════════════════════
let fetchUserInFlight: Promise<void> | null = null

interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  requiresTwoFactor: boolean
  twoFactorUsername: string | null

  login: (username: string, password: string, twoFactorCode?: string) => Promise<'ok' | '2fa'>
  logout: () => Promise<void>
  fetchUser: () => Promise<void>
  setUser: (user: User) => void
  clearTwoFactor: () => void
}

export const useAuthStore = create<AuthState>()((set, _get) => {

  // ═══════════════════════════════════════════
  // 启动时静默检查认证状态
  // 使用 Cookie 自动携带机制验证登录态；优先读取 sessionStorage 缓存
  // ═══════════════════════════════════════════
  setTimeout(async () => {
    try {
      // 1. 5 分钟内的缓存直接复用，避免重复 auth/me 网络请求
      const cached = readAuthCache()
      if (cached) {
        set({ user: normalizeUser(cached), isAuthenticated: true, isLoading: false })
        return
      }

      // 2. 静默网络请求（_silent → 401 时由拦截器完全静默降级）
      // 按请求超时：后台认证检查不应占用全局 30s（超时走下方 warn + 保留登录态分支）
      const response = await api.get('/auth/me', {
        params: { _silent: true },
        timeout: AUTH_ME_TIMEOUT_MS,
      })
      const user = response.data
      const status = (response as { status?: number })?.status
      if (user) {
        const normalized = normalizeUser(user as Record<string, unknown>)
        writeAuthCache(normalized as unknown as Record<string, unknown>)
        set({ user: normalized, isAuthenticated: true })
      } else if (status === 401) {
        // 401：确属未登录/令牌失效 → 明确清除登录态
        clearAuthCache()
        set({ user: null, isAuthenticated: false })
      } else {
        // P2-3：5xx / 网络错误 / 中止（status 0 或 >=500）→ 瞬态故障，
        // 保留现有登录态，避免后端宕机或网络抖动把用户误登出。
        logger.warn('启动认证检查失败（瞬态），保留现有登录态:', status)
      }
    } catch {
      // P2-3：网络错误/请求中止 → 瞬态故障，保留现有登录态（不误清），仅结束加载。
      // 原实现在此无条件 clearAuthCache + 置 isAuthenticated:false → 后端短暂不可达即登出。
      logger.warn('启动认证检查异常，保留现有登录态')
    } finally {
      set({ isLoading: false })
    }
  }, 0)

  return {
    user: initialUser,
    isAuthenticated: initialUser !== null,
    isLoading: true,
    requiresTwoFactor: false,
    twoFactorUsername: null,

    // ═══════════════════════════════════════════
    // 登录流程 — 必须先验证 Cookie 再标记已认证
    // ═══════════════════════════════════════════
    login: async (username, password, twoFactorCode) => {
      let userFetched = false
      let fallbackToken: string | null = null

      try {
        set({ isLoading: true })

        // 1. 调用登录 API — 后端同时设置 HttpOnly Cookie 并返回 token
        const loginResult = await authApi.login({ username, password, twoFactorCode })

        // 1a. 2FA 二次验证：返回 requires_2fa 时不发放令牌，需要用户输入动态码
        if (loginResult && 'requires_2fa' in loginResult && loginResult.requires_2fa) {
          set({ requiresTwoFactor: true, twoFactorUsername: username, isLoading: false })
          return '2fa'
        }

        // 保存 token 作为 Cookie 失效时的降级方案
        // 后端返回 snake_case access_token；同时兼容 camelCase accessToken
        const loginResultToken = loginResult as { access_token?: string | null; accessToken?: string | null }
        fallbackToken = loginResultToken?.access_token || loginResultToken?.accessToken || null

        // 2. 获取 CSRF token（必须在登录成功后、任何状态变更请求之前）
        // 说明: 后端并无 /auth/csrf 路由（只有 /agent/csrf-token）。
        // 双提交 CSRF 依赖 CsrfProtectMiddleware 在每个 GET 响应的 Set-Cookie 种下
        // csrf_token，而登录成功后的 getMe（GET）已完成该种入。
        // 旧实现显式 GET /auth/csrf 会 404 → 每次登录日志一条 404 + 一次无效请求。
        // 移除该调用；csrf cookie 由 getMe 自动完成。

        // 3. 立即获取用户信息 — 优先使用 Cookie，失败时回退到 Authorization header
        try {
          const { data: user } = await api.get<User>('/auth/me', {
            _loginFlow: true,
          } as Record<string, unknown>)
          const normalized = normalizeUser(user as unknown as Record<string, unknown>)
          writeAuthCache(normalized as unknown as Record<string, unknown>)
          set({ user: normalized, isAuthenticated: true, requiresTwoFactor: false, twoFactorUsername: null })
          userFetched = true
        } catch (error) {
          // Cookie 可能因域名不匹配（如局域网访问）未被浏览器接受
          // 回退：使用登录接口返回的 token 作为 Authorization header 重试
          if (fallbackToken) {
            try {
              const { data: user } = await api.get<User>('/auth/me', {
                _loginFlow: true,
                headers: { Authorization: `Bearer ${fallbackToken}` },
              } as Record<string, unknown>)
              const normalized = normalizeUser(user as unknown as Record<string, unknown>)
              writeAuthCache(normalized as unknown as Record<string, unknown>)
              set({ user: normalized, isAuthenticated: true, requiresTwoFactor: false, twoFactorUsername: null })
              userFetched = true
            } catch (fallbackError) {
              logger.error('Login fallback failed:', fallbackError)
              set({ isAuthenticated: false, isLoading: false })
              throw new Error('登录失败：Cookie 未被接受，请检查 CORS 和端口配置')
            }
          } else {
            logger.error('Failed to fetch user info after login:', error)
            set({ isAuthenticated: false, isLoading: false })
            throw new Error('登录失败：Cookie 未被接受，请检查 CORS 和端口配置')
          }
        }

        // 3. 初始化 CSRF token
        // 说明: 与上面第 2 步相同 —— 后端无 /auth/csrf 路由，csrf cookie 已由
        // 登录成功后的 getMe(GET) 由中间件种下，无需再显式请求。保留注释记录设计。

        // 4. 连接 WebSocket
        connectWebSocket().then((connected) => {
          logger.info('WebSocket connected after login:', connected)
        }).catch((error) => {
          logger.error('WebSocket connection error after login:', error)
        })

        return 'ok'
      } catch (error) {
        logger.error('Login error:', error)
        set({ isLoading: false })
        throw error
      } finally {
        // 如果 getMe 成功但 finally 时 isLoading 仍为 true，确保重置
        if (userFetched) {
          set({ isLoading: false })
        }
      }
    },

    clearTwoFactor: () => set({ requiresTwoFactor: false, twoFactorUsername: null }),

    logout: async () => {
      try {
        // 调用登出 API，后端会清除 HttpOnly Cookie
        await authApi.logout()
      } catch (error) {
        logger.warn('Logout API failed, continuing with local cleanup:', error)
      } finally {
        // 清理本地状态 + 认证缓存
        clearAuthCache()
        set({
          user: null,
          isAuthenticated: false,
          isLoading: false,
        })

        // 断开 WebSocket 连接
        disconnectWebSocket()
      }
    },

    fetchUser: () => {
      // 🔄 并发去重：已有 in-flight 请求时直接复用，避免重复 auth/me
      if (fetchUserInFlight) return fetchUserInFlight

      fetchUserInFlight = (async () => {
        try {
          // 🔇 _silent=true：401 属预期态（未登录），由拦截器静默降级，
          // 不触发 token 刷新/重定向，仅保留现有 auth state。
          // ⏱ 按请求超时：后台认证检查与启动静默检查统一 15s；
          // 超时（ECONNABORTED）/网络错误落到下方 catch 的 WARN 分支，
          // 只置 isLoading:false、保留登录态，不误解为登出。
          const user = await authApi.getMe({ silent: true, timeout: AUTH_ME_TIMEOUT_MS })

          // 401 静默降级时 data 为 null → 保留现有 auth state，不清除登录态
          if (!user) {
            set({ isLoading: false })
            return
          }

          const normalized = normalizeUser(user as unknown as Record<string, unknown>)
          writeAuthCache(normalized as unknown as Record<string, unknown>)
          set({ user: normalized, isAuthenticated: true, isLoading: false })

          // 连接 WebSocket
          connectWebSocket().then((connected) => {
            logger.info('WebSocket connected after fetchUser:', connected)
          }).catch((error) => {
            logger.error('WebSocket connection error after fetchUser:', error)
          })
        } catch (error) {
          // 401 = 未登录 / 令牌过期，属于预期态而非错误；
          // 原实现打成 WARN，登录未鉴权时刷新/轮询会刷屏 401，
          // 降噪：降级为 debug（保留上下文，必要时打开 devtools 还能看到）。
          if ((error as { response?: { status?: number } })?.response?.status === 401) {
            logger.debug('fetchUser 未认证（预期态），保留现有 auth state')
          } else {
            // 超时（code=ECONNABORTED）/后端 5xx/网络错误都属于瞬态故障：
            // 仅 WARN，不视为登出，不触发重定向。
            logger.warn('fetchUser failed, keeping existing auth state:', error)
          }
          // 不清除 isAuthenticated — 登录态仍然有效，只是用户信息获取失败
          set({ isLoading: false })
        } finally {
          fetchUserInFlight = null
        }
      })()

      return fetchUserInFlight
    },

    setUser: (user) => {
      const normalized = normalizeUser(user as unknown as Record<string, unknown>)
      writeAuthCache(normalized as unknown as Record<string, unknown>)
      set({ user: normalized })
    },
  }
})
