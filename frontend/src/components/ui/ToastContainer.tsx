import { useToastStore } from '@/stores/toastStore';
import { Toast, ToastTitle, ToastDescription, ToastClose, ToastViewport } from './Toast';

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
            <ToastClose onClick={() => removeToast(toast.id)} />
          </div>
        </Toast>
      ))}
    </ToastViewport>
  );
}
