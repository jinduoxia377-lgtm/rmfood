/**
 * 认证 API
 */
import api from './client'
import type { Token, User, LoginRequest } from '@/types'

export const authApi = {
  login: (data: LoginRequest) =>
    api.post<Token | { requires_2fa: boolean; username: string }>('/auth/login', {
      username: data.username,
      password: data.password,
      two_factor_code: data.twoFactorCode,
    }).then((r) => r.data),

  register: (data: LoginRequest & { email: string; full_name?: string }) =>
    api.post<User>('/auth/register', data).then((r) => r.data),

  refresh: (refreshToken: string) =>
    api.post<Token>('/auth/refresh', { refresh_token: refreshToken }).then((r) => r.data),

  /**
   * 获取当前用户信息。
   * opts.silent：静默请求（401 由拦截器降级，不触发刷新/重定向）。
   * opts.timeout：按请求超时（毫秒），供「非关键后台认证检查」使用；
   *   未传时沿用 axios 实例的全局 timeout（envConfig.api.timeout）。
   */
  getMe: (opts?: { silent?: boolean; timeout?: number }) =>
    api.get<User>('/auth/me', {
      params: {
        _t: Date.now(),
        // 🔇 静默请求：401 时由拦截器完全静默降级（不触发 token 刷新/重定向）
        ...(opts?.silent ? { _silent: true } : {}),
      },
      // 仅在显式传入时覆盖超时，避免把 0/undefined 之类误传给 axios
      ...(opts?.timeout ? { timeout: opts.timeout } : {}),
    }).then((r) => r.data),

  // 🔒 P0 安全修复: 登出 API
  logout: () => api.post('/auth/logout'),

  updateMe: (data: {
    email?: string;
    full_name?: string;
    phone?: string;
    department?: string;
    position?: string;
    bio?: string;
    website?: string;
    github?: string;
    linkedin?: string;
    avatar_url?: string | null;
  }) => api.put<User>('/auth/me', data).then((r) => r.data),

  changePassword: (oldPassword: string, newPassword: string) =>
    api.put('/auth/password', { old_password: oldPassword, new_password: newPassword }),

  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),

  resetPassword: (token: string, newPassword: string) =>
    api.post('/auth/reset-password', { token, new_password: newPassword }),

  /**
   * 邮箱预注册申请 — 平台暂未开放自助注册，
   * 未认证用户留下联系方式，由管理员开通账号。
   * 后端端点: POST /auth/pre-register (201)
   */
  preRegister: (data: { email: string; fullName?: string; department?: string }) =>
    api.post('/auth/pre-register', {
      email: data.email,
      full_name: data.fullName,
      department: data.department,
    }).then((r) => r.data),
}
