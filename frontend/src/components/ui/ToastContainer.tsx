import { useToastStore } from '@/stores/toastStore';
import { Toast, ToastTitle, ToastDescription, ToastClose, ToastAction, ToastViewport } from './Toast';

export function ToastContainer() {
  const { toasts, removeToast } = useToastStore();

  if (toasts.length === 0) {
    return null;
  }

  // Radix Toast requires a <ToastViewport> to actually render its content.
  // Previously this was a plain <div className="toast-container"> with NO viewport
  // mounted anywhere in the app, so every toast mounted in the store but rendered
  // an EMPTY container (invisible feedback app-wide). Using the Radix Viewport here
  // makes the <Toast> roots render their children.
  return (
    <ToastViewport aria-live="polite" style={{ paddingTop: 'var(--safe-area-inset-top, 0px)' }}>
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          duration={toast.duration ?? 5000}
          variant={toast.type === 'error' ? 'destructive' : toast.type === 'warning' ? 'warning' : toast.type === 'success' ? 'success' : 'default'}
        >
          <div className="flex items-start gap-3 w-full">
            <div className="flex-1">
              {toast.title && <ToastTitle>{toast.title}</ToastTitle>}
              {toast.message && <ToastDescription>{toast.message}</ToastDescription>}
            </div>
            {/* R7：可选动作按钮。ToastAction 渲染的是 Radix 的 <button>（原生可聚焦、可键盘触发），
                样式沿用 Toast 变体（success/warning/destructive 均已有配色），不另起视觉。 */}
            {toast.action && (
              <ToastAction
                altText={toast.action.altText ?? toast.action.label}
                className="self-center"
                onClick={() => {
                  // 动作回调自己会移除 toast（见 useForkMessage）；这里再兜底移除一次。
                  // removeToast 是幂等的，保证「点击后 toast 立即消失、不残留」。
                  toast.action?.onClick();
                  removeToast(toast.id);
                }}
              >
                {toast.action.label}
              </ToastAction>
            )}
            <ToastClose onClick={() => removeToast(toast.id)} />
          </div>
        </Toast>
      ))}
    </ToastViewport>
  );
}
