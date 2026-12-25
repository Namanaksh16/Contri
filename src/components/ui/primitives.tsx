"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn, initials } from "@/lib/utils";

/* ------------------------------ Button ------------------------------ */
const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 rounded-2xl font-semibold transition-all duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-brand-lime text-ink shadow-[0_12px_30px_-14px_rgba(198,255,61,0.8)] hover:brightness-105",
        purple: "bg-brand-purple text-white shadow-[0_12px_30px_-14px_rgba(139,92,246,0.8)] hover:brightness-110",
        coral: "bg-brand-coral text-white hover:brightness-105",
        outline: "border border-line bg-transparent hover:bg-surface-3",
        ghost: "hover:bg-surface-3",
        soft: "bg-surface-3 hover:brightness-110",
        dark: "bg-ink text-paper hover:bg-ink/90",
      },
      size: {
        sm: "h-9 px-3.5 text-xs",
        md: "h-11 px-4 text-sm",
        lg: "h-13 px-6 text-base",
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
    <button className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

/* ------------------------------ Card ------------------------------ */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("rounded-[24px] border border-line bg-surface-2 p-5 shadow-soft", className)} {...props}>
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
  tone?: "neutral" | "lime" | "coral" | "purple" | "blue" | "pink" | "amber";
}) {
  const tones: Record<string, string> = {
    neutral: "bg-surface-3 text-fg/80",
    lime: "bg-brand-lime/15 text-brand-lime",
    coral: "bg-brand-coral/15 text-brand-coral",
    purple: "bg-brand-purple/20 text-violet-300",
    blue: "bg-brand-blue/15 text-sky-300",
    pink: "bg-brand-pink/15 text-pink-300",
    amber: "bg-brand-amber/15 text-amber-300",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide", tones[tone], className)}>{children}</span>;
}

export function Sticker({ children, className, rotate = -6 }: { children: ReactNode; className?: string; rotate?: number }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-2xl border-2 border-ink bg-brand-lime px-3 py-1.5 text-xs font-black text-ink shadow-[3px_3px_0_#101014]", className)}
      style={{ transform: `rotate(${rotate}deg)` }}
    >
      {children}
    </span>
  );
}

/* ------------------------------ Form fields ------------------------------ */
export function Label({ children, htmlFor, className }: { children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("mb-1.5 block text-xs font-bold uppercase tracking-wider text-muted", className)}>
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
    <select className={cn("input-base appearance-none", className)} {...props}>
      {children}
    </select>
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="mt-1.5 text-xs font-medium text-brand-coral" role="alert">{children}</p>;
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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-2xl border border-line bg-surface-3/60 px-4 py-3 text-left transition hover:bg-surface-3"
    >
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
      <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-brand-lime" : "bg-fg/15")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-ink shadow transition-all", checked ? "left-[22px]" : "left-0.5 bg-fg")} />
      </span>
    </button>
  );
}

/* ------------------------------ Avatar ------------------------------ */
export function Avatar({
  name,
  color = "#8B5CF6",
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
  const sizes = { xs: "h-6 w-6 text-[10px]", sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg", xl: "h-20 w-20 text-2xl" };
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold text-ink ring-2 ring-surface", sizes[size], className)}
      style={{ background: `linear-gradient(135deg, ${color}, ${color}99)` }}
      title={name}
      aria-label={name}
    >
      {emoji ? <span aria-hidden>{emoji}</span> : initials(name)}
    </span>
  );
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
  return (
    <span className="flex items-center -space-x-2">
      {shown.map((m) => (
        <Avatar key={m.id} name={m.displayName} color={m.avatarColor} emoji={m.emoji} size={size} />
      ))}
      {rest > 0 && (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-3 text-[10px] font-bold text-muted ring-2 ring-surface">
          +{rest}
        </span>
      )}
    </span>
  );
}

/* ------------------------------ Progress ------------------------------ */
export function Progress({ value, className, tone = "purple" }: { value: number; className?: string; tone?: "purple" | "lime" | "coral" | "blue" }) {
  const colors = { purple: "bg-brand-purple", lime: "bg-brand-lime", coral: "bg-brand-coral", blue: "bg-brand-blue" };
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-fg/10", className)} role="progressbar" aria-valuenow={clamped} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all duration-500", colors[tone])} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function RingProgress({
  value,
  size = 132,
  stroke = 12,
  label,
  sublabel,
  tone = "#C6FF3D",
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
        <span className="font-display text-xl font-bold leading-none">{label}</span>
        {sublabel && <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted">{sublabel}</span>}
      </div>
    </div>
  );
}

/* ------------------------------ Skeleton & empty states ------------------------------ */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-2xl", className)} aria-hidden />;
}

export function EmptyState({ emoji, title, hint, action }: { emoji: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-line bg-surface-2/60 px-6 py-12 text-center">
      <span className="mb-3 text-5xl" aria-hidden>{emoji}</span>
      <h3 className="font-display text-xl font-bold">{title}</h3>
      {hint && <p className="mt-1.5 max-w-sm text-sm text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------ Animated counter ------------------------------ */
export function Counter({
  value,
  format,
  className,
  duration = 900,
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
      return;
    }
    const from = fromRef.current;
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

  return <span className={className}>{format(display)}</span>;
}

/* ------------------------------ Modal ------------------------------ */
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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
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
        >
          <div className="absolute inset-0 bg-ink/75 backdrop-blur-sm" onClick={onClose} aria-hidden />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 60, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className={cn(
              "relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-line bg-surface-2 shadow-soft sm:rounded-[28px]",
              maxWidth,
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-lg font-bold sm:text-xl">{title}</h2>
                {subtitle && <p className="mt-0.5 text-xs text-muted sm:text-sm">{subtitle}</p>}
              </div>
              <button
                onClick={onClose}
                aria-label="Close dialog"
                className="rounded-xl p-2 text-muted transition hover:bg-surface-3 hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 pb-6 pt-4 sm:px-6">{children}</div>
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
    <div className={cn("no-scrollbar inline-flex gap-1 overflow-x-auto rounded-2xl bg-surface-3 p-1", className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "whitespace-nowrap rounded-xl font-semibold transition-all",
            size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
            value === o.value ? "bg-brand-lime text-ink shadow" : "text-muted hover:text-fg",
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
        <h2 className="font-display text-xl font-bold sm:text-2xl">{title}</h2>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn("inline-block h-5 w-5 animate-spin rounded-full border-2 border-brand-lime border-t-transparent", className)} aria-label="Loading" />;
}
