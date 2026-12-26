import { cn } from "@/lib/utils";

export function BrandMark({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "sm"
      ? "h-8 w-8 rounded-[9px]"
      : size === "lg"
        ? "h-10 w-10 rounded-[11px]"
        : "h-9 w-9 rounded-[10px]";

  return (
    <span
      aria-hidden
      className={cn("inline-grid shrink-0 place-items-center overflow-hidden bg-brand-forest shadow-sm", dims, className)}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" fill="none">
        <circle cx="32" cy="32" r="21" stroke="#D4F568" strokeWidth="1.6" opacity="0.24" />
        <ellipse cx="32" cy="32" rx="10.5" ry="21" stroke="#D4F568" strokeWidth="1.3" opacity="0.24" />
        <line x1="11.5" y1="32" x2="52.5" y2="32" stroke="#D4F568" strokeWidth="1.3" opacity="0.24" />
        <path d="M42.5 22A14.5 14.5 0 1 0 42.5 42" stroke="#D4F568" strokeWidth="6.4" strokeLinecap="round" />
        <polygon points="46,14 49.5,22 46,20.2 42.5,22" fill="#D4F568" />
        <polygon points="46,26.5 48.5,22 46,20.2 43.5,22" fill="#A4552F" />
      </svg>
    </span>
  );
}
