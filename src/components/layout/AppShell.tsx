"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import confetti from "canvas-confetti";
import {
  Bell, Gamepad2, Home, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, ReceiptText, ScanLine, Sun, Trophy, User, Wallet, Zap,
} from "lucide-react";
import { Avatar, Button, Modal } from "@/components/ui/primitives";
import { useToast, useTheme } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { clearFetchCache } from "@/hooks/useApi";
import { cn } from "@/lib/utils";

interface ShellUser {
  id: string;
  fullName: string;
  username: string;
  avatarColor: string;
  favoriteEmoji: string;
  isDemo: boolean;
}

const SIDEBAR_LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: Home },
  { href: "/achievements", label: "Achievements", icon: Trophy },
  { href: "/fun-zone", label: "Fun Zone", icon: Gamepad2 },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/profile", label: "Profile", icon: User },
];

const QUICK_ACTIONS = [
  { label: "Add Expense", emoji: "💸", href: "/dashboard?action=add-expense", icon: Wallet },
  { label: "Quick Contri", emoji: "⚡", href: "/dashboard?action=quick", icon: Zap },
  { label: "Create Trip", emoji: "🧳", href: "/trips/new", icon: Plus },
  { label: "Record Payment", emoji: "🤝", href: "/dashboard?action=settle", icon: ReceiptText },
  { label: "Scan Receipt", emoji: "📸", href: "/dashboard?action=scan", icon: ScanLine },
  { label: "Add Member", emoji: "🫂", href: "/dashboard?action=member", icon: User },
];

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newYearOpen, setNewYearOpen] = useState(false);

  useEffect(() => {
    const checkNewYear = () => {
      const now = new Date();
      const isJan1_2027 = now.getFullYear() === 2027 && now.getMonth() === 0 && now.getDate() === 1;
      if (!isJan1_2027) return;
      try {
        if (localStorage.getItem("contri-ny-2027") === "seen") return;
      } catch { /* ignore */ }
      setNewYearOpen(true);
      confetti({ particleCount: 150, spread: 90, origin: { y: 0.55 }, colors: ["#C6FF3D", "#8B5CF6", "#FF8FD8", "#4B8BFF"] });
    };
    checkNewYear();

    // Schedule trigger right at 00:00:00 on 01/01/2027 if user already has the app open
    const target = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();
    const diff = target - Date.now();
    if (diff > 0 && diff < 24 * 60 * 60 * 1000) {
      const timer = setTimeout(checkNewYear, diff + 100);
      return () => clearTimeout(timer);
    }
  }, []);

  function dismissNewYear() {
    setNewYearOpen(false);
    try {
      localStorage.setItem("contri-ny-2027", "seen");
    } catch { /* ignore */ }
  }

  async function logout() {
    try {
      await apiPost("/api/auth/logout");
      clearFetchCache();
      router.push("/");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <div className="min-h-dvh bg-surface">
      {/* ---------- Desktop sidebar ---------- */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-surface-2/80 backdrop-blur transition-all duration-200 lg:flex",
          collapsed ? "w-[76px]" : "w-64",
        )}
        aria-label="Sidebar navigation"
      >
        <div className="flex items-center justify-between px-4 py-5">
          <Link href="/dashboard" className="flex items-center gap-2.5 font-display text-xl font-bold">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-brand-lime text-ink -rotate-6">C</span>
            {!collapsed && <span>Contri</span>}
          </Link>
          {!collapsed && (
            <button onClick={() => setCollapsed(true)} aria-label="Collapse sidebar" className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg">
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button onClick={() => setCollapsed(false)} aria-label="Expand sidebar" className="mx-auto mb-2 rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg">
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <nav className="flex flex-1 flex-col gap-1 px-3">
          {SIDEBAR_LINKS.map((l) => {
            const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
            return (
              <Link
                key={l.href}
                href={l.href}
                title={l.label}
                className={cn(
                  "flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition",
                  active ? "bg-brand-lime text-ink" : "text-muted hover:bg-surface-3 hover:text-fg",
                  collapsed && "justify-center px-0",
                )}
              >
                <l.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                {!collapsed && <span>{l.label}</span>}
              </Link>
            );
          })}
          <Link href="/trips/new" className={cn("mt-4", collapsed && "mx-auto")}>
            <Button className={cn("w-full", collapsed && "w-11 px-0")} aria-label="Create a new trip">
              <Plus className="h-4 w-4" /> {!collapsed && "New Trip"}
            </Button>
          </Link>
        </nav>

        <div className="border-t border-line p-3">
          {user.isDemo && !collapsed && (
            <p className="mb-2 rounded-xl bg-brand-amber/10 px-3 py-2 text-[11px] font-semibold text-amber-300">Demo mode · simulated data</p>
          )}
          <div className={cn("flex items-center gap-3 rounded-2xl px-2 py-2", collapsed && "justify-center px-0")}>
            <Avatar name={user.fullName} color={user.avatarColor} emoji={user.favoriteEmoji} size="sm" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{user.fullName}</p>
                <p className="truncate text-xs text-muted">@{user.username}</p>
              </div>
            )}
            {!collapsed && (
              <button onClick={logout} aria-label="Log out" title="Log out" className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-brand-coral">
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* ---------- Mobile top bar ---------- */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/85 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 font-display text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-lime text-ink -rotate-6">C</span>
          Contri
        </Link>
        <div className="flex items-center gap-1">
          <button onClick={toggleTheme} aria-label="Toggle colour theme" className="rounded-xl p-2 text-muted hover:bg-surface-3 hover:text-fg">
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/profile" aria-label="Your profile" className="rounded-xl p-1">
            <Avatar name={user.fullName} color={user.avatarColor} emoji={user.favoriteEmoji} size="sm" />
          </Link>
        </div>
      </header>

      {/* ---------- Content ---------- */}
      <div className={cn("overflow-x-hidden transition-all duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-64")}>
        <main className="mx-auto w-full max-w-6xl px-4 pb-32 pt-5 sm:px-6 lg:pb-12 lg:pt-8">
          {user.isDemo && (
            <p className="mb-4 rounded-2xl border border-brand-amber/30 bg-brand-amber/10 px-4 py-2.5 text-xs font-semibold text-amber-300 lg:hidden">
              Demo mode · simulated data and payments
            </p>
          )}
          {children}
        </main>
      </div>

      {/* ---------- Floating bottom navigation (mobile) ---------- */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden"
      >
        <div className="mx-auto flex max-w-md items-end justify-between rounded-[26px] border border-line glass px-3 py-2 shadow-soft">
          <BottomLink href="/dashboard" label="Home" icon={Home} active={pathname === "/dashboard"} />
          <BottomLink href="/dashboard#trips" label="Trips" icon={ReceiptText} active={false} />
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Add: open quick actions"
            className="-mt-7 grid h-16 w-16 place-items-center rounded-full bg-brand-lime text-ink shadow-[0_14px_34px_-10px_rgba(198,255,61,0.8)] transition active:scale-90"
          >
            <Plus className="h-7 w-7" strokeWidth={2.6} />
          </button>
          <BottomLink href="/fun-zone" label="Fun Zone" icon={Gamepad2} active={pathname.startsWith("/fun-zone")} />
          <BottomLink href="/profile" label="Me" icon={User} active={pathname.startsWith("/profile")} />
        </div>
      </nav>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Quick actions" subtitle="What are we doing?" maxWidth="max-w-md">
        <div className="grid grid-cols-2 gap-3">
          {QUICK_ACTIONS.map((a) => (
            <Link
              key={a.label}
              href={a.href}
              onClick={() => setMenuOpen(false)}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-3/60 p-4 transition hover:-translate-y-0.5 hover:bg-surface-3"
            >
              <span className="text-2xl" aria-hidden>{a.emoji}</span>
              <span className="text-sm font-bold">{a.label}</span>
            </Link>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">Adding an expense outside a trip? We will open your most recent active trip so you can pick it.</p>
      </Modal>

      <Modal open={newYearOpen} onClose={dismissNewYear} title="Happy New Year 2027! 🎉" subtitle="Wishing you and your squad unforgettable trips and zero awkward math." maxWidth="max-w-md">
        <div className="space-y-4 text-center">
          <p className="text-5xl" aria-hidden>🎆</p>
          <p className="text-sm text-muted">
            Your <span className="font-semibold text-fg">2027 Travel Calendar</span> is now unlocked on the Dashboard — track every trip day out of 365!
          </p>
          <Button className="w-full" onClick={dismissNewYear}>Let&apos;s plan 2027</Button>
        </div>
      </Modal>
    </div>
  );
}

function BottomLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof Home; active: boolean }) {
  return (
    <Link href={href} className={cn("flex w-16 flex-col items-center gap-1 rounded-2xl py-1.5 text-[10px] font-bold transition", active ? "text-brand-lime" : "text-muted hover:text-fg")}>
      <Icon className="h-5 w-5" aria-hidden />
      {label}
    </Link>
  );
}

