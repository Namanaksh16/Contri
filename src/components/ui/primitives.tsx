"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

/* ------------------------------------------------------------------
   Contri UI primitives.
   Flat, quiet surfaces · thin borders · one signature lime accent ·
   clear focus + press states · mobile-first touch targets.
------------------------------------------------------------------ */

/* ------------------------------ Button ------------------------------ */
const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-[10px] font-semibold transition-[background-color,color,border-color,transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]",
  {
    variants: {
      variant: {
        primary: "bg-brand-forest text-paper hover:brightness-110",
        accent: "bg-brand-lime text-ink hover:bg-[#c8ec58]",
        purple: "bg-brand-forest text-paper hover:brightness-110",
        coral: "bg-brand-coral text-white hover:brightness-105",
        outline: "border border-line bg-transparent text-fg hover:bg-surface-3",
        ghost: "text-fg/80 hover:bg-surface-3 hover:text-fg",
        soft: "bg-surface-3 text-fg hover:brightness-[0.97]",
        dark: "bg-ink text-paper hover:bg-ink/90",
      },
      size: {
        sm: "h-9 px-3 text-[13px]",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-5 text-[15px]",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export function Button({ className, variant, size, loading, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

/* ------------------------------ Surfaces ------------------------------ */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("rounded-2xl border border-line bg-surface-2 p-5", className)} {...props}>
      {children}
    </div>
  );
}

export function Badge({
  children,
  className,
  tone = "neutral",
}: {
  children: ReactNode;
  className?: string;
  tone?: "neutral" | "lime" | "coral" | "purple" | "blue" | "pink" | "amber" | "green" | "forest";
}) {
  const tones: Record<string, string> = {
    neutral: "border-line bg-surface-3 text-fg/75",
    lime: "border-transparent bg-brand-lime/25 text-[var(--lime-text)]",
    coral: "border-transparent bg-[var(--negative-soft)] text-brand-coral",
    purple: "border-transparent bg-[color-mix(in_srgb,var(--brand-deep)_12%,transparent)] text-brand-purple",
    blue: "border-transparent bg-[color-mix(in_srgb,var(--brand-sky)_14%,transparent)] text-brand-blue",
    pink: "border-transparent bg-[color-mix(in_srgb,var(--accent-clay)_14%,transparent)] text-brand-pink",
    amber: "border-transparent bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] text-brand-amber",
    green: "border-transparent bg-[var(--positive-soft)] text-brand-green",
    forest: "border-transparent bg-brand-forest text-paper",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Sticker({ children, className, rotate = -2 }: { children: ReactNode; className?: string; rotate?: number }) {
  return (
    <span
      className={cn(
        "stamp border-brand-forest/50 bg-surface-2/70 text-brand-forest",
        className,
      )}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      {children}
    </span>
  );
}

/* ------------------------------ Form fields ------------------------------ */
export function Label({ children, htmlFor, className }: { children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("mb-1.5 block text-[13px] font-medium text-fg/90", className)}>
      {children}
    </label>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("input-base", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("input-base min-h-[90px] resize-y", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("input-base appearance-none pr-9", className)} {...props}>
      {children}
    </select>
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="mt-1.5 text-xs font-medium text-brand-coral" role="alert">
      {children}
    </p>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-xl border border-line bg-surface-2 px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-3"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
      <span
        className={cn(
          "relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-150",
          checked ? "border-brand-forest bg-brand-forest" : "border-line bg-surface-3",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow-sm transition-all duration-150",
            checked ? "left-[calc(100%-18px)]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}

/* ------------------------------ Avatars ------------------------------ */
export function Avatar({
  name,
  color = "#164B36",
  emoji,
  size = "md",
  className,
}: {
  name: string;
  color?: string;
  emoji?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const sizes = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-8 w-8 text-[11px]",
    md: "h-10 w-10 text-[13px]",
    lg: "h-14 w-14 text-lg",
    xl: "h-20 w-20 text-2xl",
  };
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold text-ink ring-2 ring-surface-2",
        sizes[size],
        className,
      )}
      style={{ backgroundColor: color, color: readableOn(color) }}
      title={name}
      aria-label={name}
    >
      {emoji ? <span aria-hidden>{emoji}</span> : initials(name)}
    </span>
  );
}

/** Choose dark ink or paper text for a given hex background. */
function readableOn(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#191b19";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#191b19" : "#ffffff";
}

export function AvatarStack({
  members,
  max = 4,
  size = "sm",
}: {
  members: { id: string; displayName: string; avatarColor: string; emoji?: string }[];
  max?: number;
  size?: "xs" | "sm" | "md";
}) {
  const shown = members.slice(0, max);
  const rest = members.length - shown.length;
  const restSize = size === "xs" ? "h-6 w-6 text-[9px]" : size === "sm" ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-[11px]";
  return (
    <span className="flex items-center -space-x-1.5">
      {shown.map((m) => (
        <Avatar key={m.id} name={m.displayName} color={m.avatarColor} emoji={m.emoji} size={size} />
      ))}
      {rest > 0 && (
        <span className={cn("inline-flex items-center justify-center rounded-full bg-surface-3 font-semibold text-muted ring-2 ring-surface-2", restSize)}>
          +{rest}
        </span>
      )}
    </span>
  );
}

/* ------------------------------ Progress ------------------------------ */
export function Progress({
  value,
  className,
  tone = "purple",
}: {
  value: number;
  className?: string;
  tone?: "purple" | "lime" | "coral" | "blue" | "forest" | "green";
}) {
  const colors = {
    purple: "bg-brand-forest",
    forest: "bg-brand-forest",
    lime: "bg-brand-lime",
    coral: "bg-brand-coral",
    blue: "bg-brand-blue",
    green: "bg-brand-green",
  };
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-fg/10", className)}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", colors[tone])}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function RingProgress({
  value,
  size = 132,
  stroke = 10,
  label,
  sublabel,
  tone = "var(--brand-forest)",
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  sublabel?: ReactNode;
  tone?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="currentColor" strokeWidth={stroke} fill="none" className="text-fg/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={tone}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="num font-display text-xl font-semibold leading-none">{label}</span>
        {sublabel && <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.08em] text-muted">{sublabel}</span>}
      </div>
    </div>
  );
}

/* ------------------------------ States ------------------------------ */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-xl", className)} aria-hidden />;
}

export function EmptyState({
  emoji,
  title,
  hint,
  action,
}: {
  emoji: string;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-2 px-6 py-12 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-xl border border-line bg-surface-3 text-2xl" aria-hidden>
        {emoji}
      </span>
      <h3 className="mt-4 max-w-sm font-display text-lg font-semibold">{title}</h3>
      {hint && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------ Animated counter ------------------------------ */
export function Counter({
  value,
  format,
  className,
  duration = 700,
}: {
  value: number;
  format: (v: number) => string;
  className?: string;
  duration?: number;
}) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }
    const from = fromRef.current;
    if (from === value) return;
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (value - from) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduced]);

  return <span className={cn("num", className)}>{format(display)}</span>;
}

/* ------------------------------ Modal / bottom sheet ------------------------------ */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidth?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = window.setTimeout(() => {
      const auto = panelRef.current?.querySelector<HTMLElement>("[data-autofocus]");
      (auto ?? panelRef.current)?.focus();
    }, 30);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div className="absolute inset-0 bg-ink/60" onClick={onClose} aria-hidden />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface-2 shadow-pop outline-none sm:rounded-2xl",
              maxWidth,
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-muted">{subtitle}</p>}
              </div>
              <button
                onClick={onClose}
                aria-label="Close dialog"
                className="-mr-1 rounded-lg p-2 text-muted transition-colors hover:bg-surface-3 hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4 sm:px-6 sm:pb-6">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="text-sm leading-relaxed text-fg/85">{message}</div>
      <div className="mt-6 flex gap-3">
        <Button variant="soft" className="flex-1" onClick={onClose}>
          Cancel
        </Button>
        <Button variant={danger ? "coral" : "primary"} className="flex-1" onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

/* ------------------------------ Segmented tabs ------------------------------ */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  size = "md",
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      className={cn("no-scrollbar inline-flex gap-0.5 overflow-x-auto rounded-[10px] border border-line bg-surface-3 p-0.5", className)}
      role="tablist"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "whitespace-nowrap rounded-lg font-medium transition-colors duration-150",
            size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-1.5 text-[13px]",
            value === o.value ? "bg-surface-2 text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------ Section heading ------------------------------ */
export function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-display text-xl font-semibold sm:text-2xl">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-block h-5 w-5 animate-spin rounded-full border-2 border-brand-forest border-t-transparent", className)}
      aria-label="Loading"
    />
  );
}
