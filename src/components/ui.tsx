import { X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "../lib/utils";

interface IconButtonProps {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  size?: number;
}

export function IconButton({ label, icon: Icon, onClick, active, disabled, size = 17 }: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-lg p-1.5 text-muted transition-colors hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-40",
        active && "text-accent hover:text-accent",
      )}
    >
      <Icon size={size} strokeWidth={1.75} />
    </button>
  );
}

interface DialogProps {
  label: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}

/** A window over everything else. The browser handles focus and Escape. */
export function Dialog({ label, onClose, className, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className={cn(
        "m-auto max-h-[85vh] max-w-[calc(100vw-2rem)] surface animate-in overflow-hidden rounded-2xl text-ink duration-200 fade-in zoom-in-97",
        className,
      )}
    >
      {children}
    </dialog>
  );
}

export function DialogHeader({ title, onClose, children }: { title: string; onClose: () => void; children?: ReactNode }) {
  return (
    <header className="flex items-center gap-3 border-b border-line px-5 py-3">
      <h2 className="flex-1 truncate font-semibold">{title}</h2>
      {children}
      <IconButton label="Close" icon={X} onClick={onClose} />
    </header>
  );
}

interface PanelProps extends DialogProps {
  side: "left" | "right";
}

/** A sheet along one side. Escape or a click elsewhere closes it. */
export function Panel({ label, side, onClose, className, children }: PanelProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const press = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!panel.current?.contains(target) && !target.closest("[data-panel-toggle], dialog, [data-toasts]")) onClose();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  }, [onClose]);
  return (
    <aside
      ref={panel}
      aria-label={label}
      className={cn(
        "no-print fixed inset-y-3 z-40 surface flex w-80 max-w-[calc(100vw-1.5rem)] animate-in flex-col overflow-hidden rounded-2xl text-sm duration-300 fade-in",
        side === "left" ? "left-3 slide-in-from-left-4" : "right-3 slide-in-from-right-4",
        className,
      )}
    >
      {children}
    </aside>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5">
      <span>
        {label}
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full bg-ink/25 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
      />
    </label>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  value: string;
  options: readonly { id: T; label: string }[];
  onChange: (id: T, button: HTMLElement) => void;
  styleOf?: (id: T) => React.CSSProperties;
}

export function Choice<T extends string>({ label, value, options, onChange, styleOf }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-hover p-0.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={(e) => onChange(option.id, e.currentTarget)}
          style={styleOf?.(option.id)}
          className={cn(
            "flex-1 rounded-md px-1.5 py-1 text-[13px] transition-colors",
            option.id === value ? "bg-panel font-medium shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
