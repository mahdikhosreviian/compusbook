import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastType = "success" | "error" | "info" | "warning";

type ToastInput = {
  message: string;
  title?: string;
  type?: ToastType;
  duration?: number;
};

type Toast = ToastInput & { id: number };

type ToastValue = {
  showToast: (input: ToastInput) => number;
  dismissToast: (id: number) => void;
};

const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const counter = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = ++counter.current;
      const toast: Toast = { ...input, id };
      setToasts((current) => [...current.slice(-3), toast]);
      const duration = input.duration ?? 5200;
      if (duration > 0) {
        window.setTimeout(() => dismissToast(id), duration);
      }
      return id;
    },
    [dismissToast],
  );

  const value = useMemo<ToastValue>(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="toast-stack"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast--${toast.type ?? "info"}`}
            role={toast.type === "error" ? "alert" : "status"}
          >
            <span className="toast__icon" aria-hidden="true">
              {toast.type === "success"
                ? "✓"
                : toast.type === "error"
                  ? "!"
                  : toast.type === "warning"
                    ? "⚠"
                    : "i"}
            </span>
            <div className="toast__body">
              {toast.title ? (
                <strong className="toast__title">{toast.title}</strong>
              ) : null}
              <span className="toast__message">{toast.message}</span>
            </div>
            <button
              type="button"
              className="toast__close"
              onClick={() => dismissToast(toast.id)}
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
