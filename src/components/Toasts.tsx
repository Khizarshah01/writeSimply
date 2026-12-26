import { AlertCircle, CheckCircle } from "lucide-react";
import { useEffect } from "react";
import type { Toast } from "../hooks/useToasts";

const ICONS = {
  success: <CheckCircle size={16} className="text-good" />,
  error: <AlertCircle size={16} className="text-bad" />,
  info: null,
};

export default function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div data-toasts role="status" className="no-print fixed bottom-14 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const { id, type, message, action } = toast;
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(id), action ? 8000 : type === "error" ? 6000 : 2800);
    return () => clearTimeout(timer);
  }, [id, type, action, onDismiss]);
  return (
    <div className="surface is-small flex max-w-md animate-in items-center gap-2.5 rounded-[1.25rem] px-4 py-2 text-[13px] duration-300 fade-in slide-in-from-bottom-2">
      {ICONS[type] && <span className="shrink-0">{ICONS[type]}</span>}
      <span>{message}</span>
      {action && (
        <button
          type="button"
          onClick={() => {
            onDismiss(id);
            action.run();
          }}
          className="-my-1 shrink-0 rounded-lg px-2 py-1 font-medium text-accent hover:bg-hover"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
