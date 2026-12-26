import { useCallback, useRef, useState } from "react";

export interface Toast {
  id: number;
  type: "success" | "error" | "info";
  message: string;
  action?: { label: string; run: () => void };
}

export type ShowToast = (type: Toast["type"], message: string, action?: Toast["action"]) => void;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback<ShowToast>((type, message, action) => {
    const toast = { id: next.current++, type, message, action };
    // The same message again replaces the old one instead of piling up.
    setToasts((all) => [...all.filter((t) => t.message !== message), toast].slice(-3));
  }, []);
  return { toasts, show, dismiss };
}
