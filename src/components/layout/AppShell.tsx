"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import confetti from "canvas-confetti";
import {
  Bell, Gamepad2, Home, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Plus, ReceiptText, RefreshCw, Sun, Ticket, Trophy, User, Wallet, WifiOff, Zap,
} from "lucide-react";
import { Avatar, Button, Modal } from "@/components/ui/primitives";
import { BrandMark } from "@/components/ui/BrandMark";
import { useToast, useTheme } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { flushOfflineExpenses, flushOfflineTrips, getLastSyncedAt, getOfflineExpenses, getOfflineTrips } from "@/lib/client/offline-queue";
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

const TRIP_LINK = { href: "/dashboard", label: "Trips", icon: Ticket };

const SIDEBAR_GROUPS = [
  {
    label: "Trips",
    links: [{ href: "/dashboard", label: "Dashboard", icon: Home }],
  },
  {
    label: "In the group",
    links: [
      { href: "/fun-zone", label: "Fun Zone", icon: Gamepad2 },
      { href: "/achievements", label: "Achievements", icon: Trophy },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "You",
    links: [{ href: "/profile", label: "Profile", icon: User }],
  },
];

// Only actions that Contri actually supports are listed here.
const QUICK_ACTIONS = [
  { label: "Add expense", href: "/dashboard?action=add-expense", icon: Wallet },
  { label: "Quick Contri", href: "/dashboard?action=quick", icon: Zap },
  { label: "Record payment", href: "/dashboard?action=settle", icon: ReceiptText },
  { label: "New trip", href: "/trips/new", icon: Plus },
  { label: "Add member", href: "/dashboard?action=member", icon: User },
];

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newYearOpen, setNewYearOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncingOffline, setSyncingOffline] = useState(false);

  useEffect(() => {
    const refreshQueueState = () => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
      setPendingSyncCount(getOfflineExpenses().length + getOfflineTrips().length);
      setLastSyncedAt(getLastSyncedAt());
    };

    const runSync = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (getOfflineExpenses().length === 0 && getOfflineTrips().length === 0) return;
      setSyncingOffline(true);
      try {
        const tripRes = await flushOfflineTrips();
        const expRes = await flushOfflineExpenses();
        const totalSynced = tripRes.synced + expRes.synced;
        if (totalSynced > 0) {
          toast(`Synced ${totalSynced} offline item${totalSynced === 1 ? "" : "s"}.`, "success");
          router.refresh();
        }
      } finally {
        setSyncingOffline(false);
        refreshQueueState();
      }
    };

    refreshQueueState();
    void runSync();

    const onOnline = () => {
      refreshQueueState();
      void runSync();
    };
    const onOffline = () => refreshQueueState();

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("contri-offline-queue-change", refreshQueueState);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("contri-offline-queue-change", refreshQueueState);
    };
  }, [router, toast]);

  async function syncNow() {
    if (syncingOffline) return;
    setSyncingOffline(true);
    try {
      const tripRes = await flushOfflineTrips();
      const expRes = await flushOfflineExpenses();
      const totalSynced = tripRes.synced + expRes.synced;
      const totalRemaining = tripRes.remaining + expRes.remaining;
      if (totalSynced > 0) {
        toast(`Synced ${totalSynced} offline item${totalSynced === 1 ? "" : "s"}.`, "success");
        router.refresh();
      } else if (totalRemaining > 0) {
        toast("Still unable to sync offline items. Check your connection.", "error");
      }
    } finally {
      setSyncingOffline(false);
      setPendingSyncCount(getOfflineExpenses().length + getOfflineTrips().length);
      setLastSyncedAt(getLastSyncedAt());
    }
  }

  useEffect(() => {
    const checkNewYear = () => {
      const now = new Date();
      const isJan1_2027 = now.getFullYear() === 2027 && now.getMonth() === 0 && now.getDate() === 1;
      if (!isJan1_2027) return;
      try {
        if (localStorage.getItem("contri-ny-2027") === "seen") return;
      } catch { /* ignore */ }
      setNewYearOpen(true);
      confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 }, colors: ["#D4F568", "#164B36", "#B08A3E"] });
    };
    checkNewYear();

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
      if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_APP_CACHE" });
      }
      router.push("/");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  return (
    <div className="min-h-dvh bg-surface">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-brand-forest focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      {/* ---------- Desktop navigation rail ---------- */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-surface-2 transition-[width] duration-200 lg:flex",
          collapsed ? "w-[72px]" : "w-[236px]",
        )}
        aria-label="Main navigation"
      >
        <div className={cn("flex items-center px-4 py-5", collapsed ? "justify-center px-2" : "justify-between")}>
          <Link href="/dashboard" className="flex items-center gap-2.5" aria-label="Contri dashboard">
            <BrandMark size="md" />
            {!collapsed && <span className="font-display text-xl font-semibold tracking-tight">Contri</span>}
          </Link>
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <button
            onClick={() => setCollapsed(false)}
            aria-label="Expand sidebar"
            className="mx-auto mb-2 rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <div className="px-3">
          <Link href="/trips/new" className={cn("block", collapsed && "flex justify-center")}>
            <Button className={cn("w-full", collapsed && "w-10 px-0")} aria-label="Create a new trip">
              <Plus className="h-4 w-4" aria-hidden /> {!collapsed && "New trip"}
            </Button>
          </Link>
        </div>

        <nav className="mt-5 flex flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && <p className="mb-1.5 px-3 text-[11px] font-medium text-muted">{group.label}</p>}
              <div className="flex flex-col gap-0.5">
                {group.links.map((l) => {
                  const active = pathname === l.href || pathname.startsWith(`${l.href}/`);
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      title={l.label}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-10 items-center gap-2.5 rounded-[10px] px-3 text-sm font-medium transition-colors duration-150",
                        active ? "bg-brand-forest text-paper" : "text-muted hover:bg-surface-3 hover:text-fg",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <l.icon className="h-[17px] w-[17px] shrink-0" aria-hidden />
                      {!collapsed && <span>{l.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-line p-3">
          {(!isOnline || pendingSyncCount > 0) && !collapsed && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-muted">
                <WifiOff className="h-3.5 w-3.5 text-amber-400" aria-hidden />
                {!isOnline ? "Offline" : `${pendingSyncCount} pending`}
              </span>
              {isOnline && pendingSyncCount > 0 && (
                <button
                  type="button"
                  onClick={syncNow}
                  disabled={syncingOffline}
                  className="inline-flex items-center gap-1 font-medium text-brand-lime hover:underline"
                >
                  <RefreshCw className={cn("h-3 w-3", syncingOffline && "animate-spin")} aria-hidden />
                  Sync
                </button>
              )}
            </div>
          )}
          {lastSyncedAt && pendingSyncCount === 0 && !isOnline && !collapsed && (
            <p className="mb-2 text-[10px] text-muted">
              Last synced {new Date(lastSyncedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            </p>
          )}
          {user.isDemo && !collapsed && (
            <p className="mb-2 rounded-lg bg-[color-mix(in_srgb,var(--warning)_12%,transparent)] px-3 py-2 text-[11px] font-medium text-amber-300">
              Demo mode · simulated data
            </p>
          )}
          <div className={cn("flex items-center gap-2.5", collapsed && "flex-col")}>
            <Link href="/profile" className="shrink-0 rounded-full" aria-label="Your profile">
              <Avatar name={user.fullName} color={user.avatarColor} emoji={user.favoriteEmoji} size="sm" />
            </Link>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{user.fullName}</p>
                <p className="truncate text-[11px] text-muted">@{user.username}</p>
              </div>
            )}
            <button
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light theme" : "Dark theme"}
              className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-fg"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={logout}
              aria-label="Log out"
              title="Log out"
              className={cn("rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-brand-coral", collapsed && "hidden")}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ---------- Mobile top bar ---------- */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] px-4 py-2.5 backdrop-blur-md lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2" aria-label="Contri dashboard">
          <BrandMark size="sm" />
          <span className="font-display text-lg font-semibold tracking-tight">Contri</span>
        </Link>
        <div className="flex items-center gap-0.5">
          {(!isOnline || pendingSyncCount > 0) && (
            <button
              type="button"
              onClick={syncNow}
              disabled={!isOnline || syncingOffline}
              title={!isOnline ? "Offline mode — drafts saved locally" : `${pendingSyncCount} pending offline expense(s)`}
              className="mr-1 inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-amber-300"
            >
              {!isOnline ? (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden />
                  <span>Offline</span>
                </>
              ) : (
                <>
                  <RefreshCw className={cn("h-3 w-3", syncingOffline && "animate-spin")} aria-hidden />
                  <span>{pendingSyncCount}</span>
                </>
              )}
            </button>
          )}
          <button
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link href="/notifications" aria-label="Notifications" className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg">
            <Bell className="h-4 w-4" />
          </Link>
          <Link href="/profile" aria-label="Your profile" className="grid h-10 w-10 place-items-center rounded-lg">
            <Avatar name={user.fullName} color={user.avatarColor} emoji={user.favoriteEmoji} size="sm" />
          </Link>
        </div>
      </header>

      {/* ---------- Content ---------- */}
      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[72px]" : "lg:pl-[236px]")}>
        <main id="content" className="mx-auto w-full max-w-6xl px-4 pb-32 pt-5 sm:px-6 lg:pb-14 lg:pt-9">
          {user.isDemo && (
            <p className="mb-4 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-[12px] font-medium text-amber-300 lg:hidden">
              Demo mode · simulated data and payments
            </p>
          )}
          {children}
        </main>
      </div>

      {/* ---------- Mobile bottom navigation ---------- */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[color-mix(in_srgb,var(--surface-2)_94%,transparent)] px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto flex max-w-md items-end justify-between">
          <BottomLink href="/dashboard" label="Home" icon={Home} active={pathname === "/dashboard"} />
          <BottomLink href="/dashboard#trips" label="Trips" icon={TRIP_LINK.icon} active={false} />
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Open add menu"
            className="-mt-6 grid h-14 w-14 place-items-center rounded-full bg-brand-forest text-brand-lime shadow-pop transition active:scale-95"
          >
            <Plus className="h-6 w-6" strokeWidth={2.2} />
          </button>
          <BottomLink href="/notifications" label="Activity" icon={Bell} active={pathname.startsWith("/notifications")} />
          <BottomLink href="/profile" label="Profile" icon={User} active={pathname.startsWith("/profile")} />
        </div>
      </nav>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Quick actions" subtitle="Start something new." maxWidth="max-w-md">
        <div className="grid grid-cols-2 gap-2.5">
          {QUICK_ACTIONS.map((a) => (
            <Link
              key={a.label}
              href={a.href}
              onClick={() => setMenuOpen(false)}
              className="flex min-h-[76px] flex-col justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5 transition-colors hover:bg-surface-3"
            >
              <a.icon className="h-[18px] w-[18px] text-brand-forest" aria-hidden />
              <span className="text-[13px] font-medium">{a.label}</span>
            </Link>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3.5">
          <Link href="/notifications" onClick={() => setMenuOpen(false)} className="text-[13px] font-medium text-muted hover:text-fg">
            Notifications
          </Link>
          <button
            onClick={() => { setMenuOpen(false); logout(); }}
            className="flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-brand-coral"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden /> Log out
          </button>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">
          Adding an expense opens your most recent trip. Open a trip first to pick a different one.
        </p>
      </Modal>

      <Modal open={newYearOpen} onClose={dismissNewYear} title="Happy New Year 2027" subtitle="Wishing you and your squad unforgettable trips and zero awkward math." maxWidth="max-w-md">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted">
            Your <span className="font-medium text-fg">2027 Travel Calendar</span> is now unlocked on the dashboard — track every trip day out of 365.
          </p>
          <Button className="w-full" onClick={dismissNewYear}>Let&apos;s plan 2027</Button>
        </div>
      </Modal>
    </div>
  );
}

function BottomLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof Home; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-medium transition-colors",
        active ? "text-brand-forest" : "text-muted hover:text-fg",
      )}
    >
      <Icon className="h-[19px] w-[19px]" aria-hidden />
      {label}
    </Link>
  );
}

