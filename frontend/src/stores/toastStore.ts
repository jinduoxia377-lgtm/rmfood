import { create } from 'zustand'

export type ToastType = 'success' | 'warning' | 'error' | 'info'

/**
 * 可选的动作按钮（R7：让 toast 里的「查看」真正可点）。
 *
 * 只存「渲染所需的最小数据 + 回调」，不存 JSX：store 是纯数据层，
 * 渲染交给 components/ui/ToastContainer（Radix ToastAction，本身是 <button>）。
 * - label：按钮可见文本（无障碍可读名）
 * - altText：给读屏用户的动作说明（Radix ToastAction 要求，可选）
 * - onClick：动作本体；回调内部负责移除自身 toast，保证「点了立即消失」
 */
export interface ToastActionConfig {
  label: string
  altText?: string
  onClick: () => void
}

export interface Toast {
  id: string
  type: ToastType
  title?: string
  message?: string
  duration?: number
  createdAt: number
  /** 可选动作按钮；只有需要用户真正「点一下」的 toast 才带（如分支成功的「查看」） */
  action?: ToastActionConfig
}

interface ToastStore {
  toasts: Toast[]
  addToast: (toast: Omit<Toast, 'id' | 'createdAt'>) => string
  removeToast: (id: string) => void
  clearAll: () => void
  getCurrentToasts: () => Toast[]
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

const DEFAULT_DURATION = 5000

export const useToastStore = create<ToastStore>((set, get) => ({
  toasts: [],

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
    const duration = toast.duration ?? DEFAULT_DURATION
    const newToast: Toast = {
      ...toast,
      id,
      createdAt: Date.now(),
    }

    set((state) => {
      // 最多显示 3 条 Toast，超出时移除最旧的
      const MAX_TOASTS = 3
      const updated = [...state.toasts, newToast]
      const trimmed = updated.length > MAX_TOASTS ? updated.slice(-MAX_TOASTS) : updated
      return { toasts: trimmed }
    })

    if (duration > 0) {
      const timeout = setTimeout(() => {
        get().removeToast(id)
      }, duration)
      toastTimeouts.set(id, timeout)
    }

    return id
  },

  removeToast: (id: string) => {
    const timeout = toastTimeouts.get(id)
    if (timeout) {
      clearTimeout(timeout)
      toastTimeouts.delete(id)
    }

    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }))
  },

  clearAll: () => {
    toastTimeouts.forEach((timeout) => clearTimeout(timeout))
    toastTimeouts.clear()
    set({ toasts: [] })
  },

  getCurrentToasts: () => {
    return get().toasts
  },
}))
