"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDownLeft, ArrowLeft, ArrowUpRight, BarChart3, Check, CheckCircle2, ChevronRight, Clock, Copy, Gamepad2, HandCoins, LayoutDashboard, MapPin, MessageSquare, Pencil, Plus, ReceiptText, Scale, Share2, Sparkles, Trophy, Users,
} from "lucide-react";
import { AvatarStack, Button, Card, EmptyState, Input, Label, Modal, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { useFetch } from "@/hooks/useApi";
import { apiGet, apiPatch, apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { coverGradient, TRIP_TYPES } from "@/lib/constants/categories";
import { formatDateRange } from "@/lib/utils";
import type { TripDetail } from "@/types/api";
import type { ExpenseRecord, TripStatus } from "@/types";
import { OverviewTab, type QuickAction } from "./OverviewTab";
import { EnableNotificationsCard } from "@/components/notifications/EnableNotificationsCard";

const TabSkeleton = () => <Skeleton className="h-64 w-full" />;
const ExpensesTab = dynamic(() => import("./ExpensesTab").then((m) => m.ExpensesTab), { loading: TabSkeleton });
const BalancesTab = dynamic(() => import("./BalancesTab").then((m) => m.BalancesTab), { loading: TabSkeleton });
const SettleTab = dynamic(() => import("./SettleTab").then((m) => m.SettleTab), { loading: TabSkeleton });
const MembersTab = dynamic(() => import("./MembersTab").then((m) => m.MembersTab), { loading: TabSkeleton });
const ChatTab = dynamic(() => import("./ChatTab").then((m) => m.ChatTab), { loading: TabSkeleton });
const AnalyticsTab = dynamic(() => import("./AnalyticsTab").then((m) => m.AnalyticsTab), { loading: TabSkeleton });
const GamesTab = dynamic(() => import("./GamesTab").then((m) => m.GamesTab), { loading: TabSkeleton });
const AchievementsTab = dynamic(() => import("./AchievementsTab").then((m) => m.AchievementsTab), { loading: TabSkeleton });
const AddExpenseModal = dynamic(() => import("./AddExpenseModal").then((m) => m.AddExpenseModal));

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, primary: true },
  { id: "expenses", label: "Expenses", icon: ReceiptText, primary: true },
  { id: "balances", label: "Balances", icon: Scale, primary: true },
  { id: "settle", label: "Settle up", icon: HandCoins, primary: true },
  { id: "members", label: "Members", icon: Users, primary: false },
  { id: "chat", label: "Chat", icon: MessageSquare, primary: false },
  { id: "analytics", label: "Analytics", icon: BarChart3, primary: false },
  { id: "games", label: "Games", icon: Gamepad2, primary: false },
  { id: "achievements", label: "Achievements", icon: Trophy, primary: false },
] as const;
type TabId = (typeof TABS)[number]["id"];
const PRIMARY_TABS = TABS.filter((t) => t.primary);
const SECONDARY_TABS = TABS.filter((t) => !t.primary);

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  upcoming: "Upcoming",
  completed: "Completed",
  settled: "Settled",
};

export function TripClient() {
  const params = useParams<{ tripId: string }>();
  const tripId = params.tripId;
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { data: detail, loading, error, reload } = useFetch<TripDetail>(tripId ? `/api/trips/${tripId}` : null);

  const tabParam = searchParams.get("tab") as TabId | null;
  const [tab, setTab] = useState<TabId>(TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : "overview");
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [quickMode, setQuickMode] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [memberOpen, setMemberOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [showJoinPush, setShowJoinPush] = useState(() => searchParams.get("joined") === "1");
  const handledAction = useRef(false);

  const goTab = useCallback((next: string) => {
    if (!TABS.some((t) => t.id === next)) return;
    setTab(next as TabId);
    setMoreOpen(false);
    router.replace(`/trips/${tripId}?tab=${next}`, { scroll: false });
  }, [router, tripId]);

  useEffect(() => {
    if (tabParam && TABS.some((t) => t.id === tabParam) && tabParam !== tab) setTab(tabParam as TabId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam]);

  useEffect(() => {
    if (!detail || handledAction.current) return;
    const add = searchParams.get("add");
    const quick = searchParams.get("quick");
    const member = searchParams.get("member");
    if (member) {
      handledAction.current = true;
      setTab("members");
      setMemberOpen(true);
    } else if (quick) {
      handledAction.current = true;
      setTab("expenses");
      setQuickMode(true);
      setEditing(null);
      setExpenseOpen(true);
    } else if (add) {
      handledAction.current = true;
      setTab("expenses");
      setQuickMode(false);
      setEditing(null);
      setExpenseOpen(true);
    }
  }, [detail, searchParams]);

  const canAdd = useMemo(() => {
    if (!detail) return false;
    if (detail.role === "viewer") return false;
    if (detail.role === "owner" || detail.role === "admin") return true;
    return detail.trip.settings.allowMembersAddExpenses;
  }, [detail]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36" />
        <div className="grid gap-6 lg:grid-cols-[176px_minmax(0,1fr)]">
          <Skeleton className="hidden h-64 lg:block" />
          <div className="space-y-4"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>
        </div>
      </div>
    );
  }
  if (error || !detail) {
    return (
      <EmptyState
        emoji="🧭"
        title="This trip is not here"
        hint={error ?? "It may have been deleted, or you are not a member."}
        action={<Link href="/dashboard"><Button>Back to dashboard</Button></Link>}
      />
    );
  }

  const { trip } = detail;
  const currency = trip.baseCurrency;
  const activeMembers = detail.members.filter((m) => m.status === "active");

  function openAdd(quick = false) {
    setEditing(null);
    setQuickMode(quick);
    setExpenseOpen(true);
  }

  async function onQuickAction(a: QuickAction) {
    if (a === "add") openAdd(false);
    else if (a === "member") { goTab("members"); setMemberOpen(true); }
    else if (a === "settle") goTab("settle");
    else if (a === "report") goTab("analytics");
    else if (a === "game") goTab("games");
    else if (a === "share") setShareOpen(true);
  }

  return (
    <div className="space-y-5">
      {/* ---------- Compact trip header ---------- */}
      <Card className="overflow-hidden p-0">
        <div className="relative px-4 py-4 sm:px-6 sm:py-5" style={{ background: coverGradient(trip.cover) }}>
          <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/35 to-ink/10" aria-hidden />
          <div className="relative text-paper">
            <div className="flex items-center justify-between gap-3">
              <Link href="/dashboard" className="inline-flex items-center gap-1 text-[12px] font-medium text-paper/80 hover:text-paper">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All trips
              </Link>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="rounded-md border border-paper/20 bg-ink/35 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                  {trip.isArchived ? "Archived" : STATUS_LABEL[trip.status] ?? trip.status}
                </span>
                <span className="rounded-md border border-paper/20 bg-ink/35 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                  {trip.tripType}
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
              <div className="min-w-0 sm:flex-1">
                <h1 className="break-words font-display text-[1.75rem] font-semibold leading-[1.05] tracking-tight sm:text-[2.1rem]">
                  {trip.emoji} {trip.name}
                </h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-paper/85">
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {trip.destination || "Destination not set"}</span>
                  <span>{formatDateRange(trip.startDate, trip.endDate)}</span>
                  <span className="mono">{currency}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="soft" className="border border-paper/15 bg-ink/40 text-paper hover:bg-ink/60" onClick={() => setShareOpen(true)}>
                  <Share2 className="h-3.5 w-3.5" aria-hidden /> Invite
                </Button>
                <Button size="sm" variant="soft" className="border border-paper/15 bg-ink/40 text-paper hover:bg-ink/60" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
                </Button>
                <Link href={`/trips/${trip.id}/wrapped`}>
                  <Button size="sm" variant="accent"><Sparkles className="h-3.5 w-3.5" aria-hidden /> Wrapped</Button>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Financial identity strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-dashed border-line px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <AvatarStack members={activeMembers} max={6} size="sm" />
            <span className="text-[13px] text-muted">{activeMembers.length} members</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <p className="flex items-baseline gap-1.5 text-[13px]">
              <span className="text-muted">
                {detail.myNetMinor > 0 ? "You'll receive" : detail.myNetMinor < 0 ? "You owe" : "Your balance"}
              </span>
              <span
                className={`num inline-flex items-center gap-1 font-display text-lg font-semibold ${
                  detail.myNetMinor > 0 ? "text-brand-green" : detail.myNetMinor < 0 ? "text-brand-coral" : "text-muted"
                }`}
              >
                {detail.myNetMinor > 0 && <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden />}
                {detail.myNetMinor < 0 && <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />}
                {detail.myNetMinor === 0 && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                {detail.myNetMinor === 0 ? formatMoney(0, currency) : formatMoney(Math.abs(detail.myNetMinor), currency)}
              </span>
            </p>
            {detail.myPendingMinor > 0 && (
              <p className="flex items-center gap-1 text-[12px] text-brand-amber">
                <Clock className="h-3.5 w-3.5" aria-hidden /> {formatMoney(detail.myPendingMinor, currency)} pending
              </p>
            )}
            <p className="hidden text-[13px] text-muted sm:block">
              Total <span className="num font-medium text-fg">{formatMoney(detail.totalExpensesMinor, currency)}</span>
            </p>
          </div>
        </div>
      </Card>

      {/* ---------- Mobile: primary tabs + More ---------- */}
      <div className="no-scrollbar sticky top-[52px] z-20 -mx-4 flex gap-1 overflow-x-auto border-b border-line bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] px-4 py-2 backdrop-blur-md lg:hidden">
        {PRIMARY_TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => goTab(t.id)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors ${
              tab === t.id ? "bg-brand-forest text-paper" : "text-muted hover:bg-surface-3 hover:text-fg"
            }`}
          >
            <t.icon className="h-4 w-4" aria-hidden />
            {t.label}
          </button>
        ))}
        <button
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors ${
            !PRIMARY_TABS.some((t) => t.id === tab) ? "bg-brand-forest text-paper" : "text-muted hover:bg-surface-3 hover:text-fg"
          }`}
        >
          {!PRIMARY_TABS.some((t) => t.id === tab) ? TABS.find((t) => t.id === tab)?.label : "More"}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>

      {showJoinPush && (
        <div className="relative">
          <EnableNotificationsCard compact />
          <button
            type="button"
            onClick={() => setShowJoinPush(false)}
            aria-label="Dismiss notification prompt"
            className="absolute right-3 top-2 text-xs text-muted hover:text-fg"
          >
            ✕
          </button>
        </div>
      )}

      {/* ---------- Desktop rail + content ---------- */}
      <div className="grid gap-6 lg:grid-cols-[172px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav className="sticky top-6 space-y-5" aria-label="Trip sections">
            <div>
              <p className="eyebrow mb-1.5 px-2.5">Trip</p>
              <div className="space-y-0.5">
                {PRIMARY_TABS.map((t) => (
                  <RailButton key={t.id} active={tab === t.id} onClick={() => goTab(t.id)} icon={<t.icon className="h-4 w-4" aria-hidden />} label={t.label} />
                ))}
              </div>
            </div>
            <div>
              <p className="eyebrow mb-1.5 px-2.5">More</p>
              <div className="space-y-0.5">
                {SECONDARY_TABS.map((t) => (
                  <RailButton key={t.id} active={tab === t.id} onClick={() => goTab(t.id)} icon={<t.icon className="h-4 w-4" aria-hidden />} label={t.label} />
                ))}
                <Link
                  href={`/trips/${trip.id}/wrapped`}
                  className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-3 hover:text-fg"
                >
                  <Sparkles className="h-4 w-4" aria-hidden /> Wrapped
                </Link>
              </div>
            </div>
            {canAdd && (
              <Button className="w-full" size="sm" onClick={() => openAdd(false)}>
                <Plus className="h-4 w-4" aria-hidden /> Add expense
              </Button>
            )}
          </nav>
        </aside>

        <div className="min-w-0">
          {trip.description && tab === "overview" && <p className="-mt-1 mb-4 px-0.5 text-sm leading-relaxed text-muted">{trip.description}</p>}

          <div role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
            {tab === "overview" && <OverviewTab detail={detail} onAction={onQuickAction} onGoTab={goTab} />}
            {tab === "expenses" && (
              <ExpensesTab
                detail={detail}
                canAdd={canAdd}
                onAdd={() => openAdd(false)}
                onQuick={() => openAdd(true)}
                onEdit={(e) => { setEditing(e); setQuickMode(false); setExpenseOpen(true); }}
                onChanged={reload}
              />
            )}
            {tab === "balances" && <BalancesTab detail={detail} />}
            {tab === "settle" && <SettleTab detail={detail} onChanged={reload} />}
            {tab === "members" && <MembersTab detail={detail} onChanged={reload} addOpen={memberOpen} onAddOpenChange={setMemberOpen} />}
            {tab === "chat" && <ChatTab detail={detail} onGoTab={goTab} onAddExpense={() => openAdd(false)} />}
            {tab === "analytics" && <AnalyticsTab detail={detail} onGoTab={goTab} onAdd={() => openAdd(false)} />}
            {tab === "games" && <GamesTab detail={detail} onChanged={reload} />}
            {tab === "achievements" && <AchievementsTab detail={detail} />}
          </div>
        </div>
      </div>

      {/* Floating add expense on mobile */}
      {canAdd && tab !== "settle" && tab !== "chat" && (
        <button
          onClick={() => openAdd(false)}
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+72px)] right-4 z-30 flex h-12 items-center gap-2 rounded-full bg-brand-forest px-4 text-[13px] font-semibold text-paper shadow-pop transition active:scale-95 lg:hidden"
          aria-label="Add an expense"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add expense
        </button>
      )}

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More in this trip" subtitle={trip.name} maxWidth="max-w-md">
        <div className="grid gap-2">
          {[...SECONDARY_TABS, { id: "wrapped", label: "Wrapped", icon: Sparkles }].map((t) => {
            if (t.id === "wrapped") {
              return (
                <Link
                  key={t.id}
                  href={`/trips/${trip.id}/wrapped`}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-sm font-medium transition-colors hover:bg-surface-3"
                >
                  <t.icon className="h-4 w-4 text-brand-forest" aria-hidden /> {t.label}
                  <ChevronRight className="ml-auto h-4 w-4 text-muted" aria-hidden />
                </Link>
              );
            }
            const item = t as (typeof SECONDARY_TABS)[number];
            return (
              <button
                key={item.id}
                onClick={() => goTab(item.id)}
                className={`flex min-h-12 items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors ${
                  tab === item.id ? "border-brand-forest bg-brand-forest text-paper" : "border-line bg-surface-2 hover:bg-surface-3"
                }`}
              >
                <item.icon className="h-4 w-4" aria-hidden /> {item.label}
                <ChevronRight className="ml-auto h-4 w-4 opacity-60" aria-hidden />
              </button>
            );
          })}
        </div>
      </Modal>

      <AddExpenseModal
        open={expenseOpen}
        onClose={() => { setExpenseOpen(false); setEditing(null); }}
        detail={detail}
        editing={editing}
        startQuick={quickMode}
        onSaved={reload}
      />

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} detail={detail} />
      <EditTripModal open={editOpen} onClose={() => setEditOpen(false)} detail={detail} onSaved={reload} />
    </div>
  );
}

function RailButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-medium transition-colors ${
        active ? "bg-brand-forest text-paper" : "text-muted hover:bg-surface-3 hover:text-fg"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

/* ------------------------------ Share / Invite modal ------------------------------ */
function ShareModal({ open, onClose, detail }: { open: boolean; onClose: () => void; detail: TripDetail }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState("");
  const fallbackLink = typeof window !== "undefined" ? `${window.location.origin}/trips/${detail.trip.id}` : "";
  const link = inviteLink || fallbackLink;
  const text = `You're invited to ${detail.trip.name} ${detail.trip.emoji}\nOrganized by ${detail.members.find((m) => m.role === "owner")?.displayName ?? "the owner"}\n${detail.members.filter((m) => m.status === "active").length} members · ${formatDateRange(detail.trip.startDate, detail.trip.endDate)}\nJoin the squad on Contri:`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    apiGet<{ url: string }>(`/api/trips/${detail.trip.id}/invite`)
      .then((res) => {
        if (!active) return;
        setInviteLink(res.data.url);
        return import("qrcode").then((mod) =>
          mod.toDataURL(res.data.url, { width: 440, margin: 1, color: { dark: "#191B19", light: "#D4F568" } }),
        );
      })
      .then((url) => {
        if (active && url) setQr(url);
      })
      .catch(() => {
        if (active) setQr(null);
      });
    return () => { active = false; };
  }, [open, detail.trip.id]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${text}\n${link}`);
      setCopied(true);
      toast("Invite copied. Paste it in your group chat.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Could not copy automatically. Select and copy the link.", "error");
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite your squad" subtitle="Anyone with this link or QR code can sign in and join this trip." maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="rounded-xl border border-line bg-surface-3/60 p-4">
          <p className="font-display text-lg font-semibold">{detail.trip.emoji} {detail.trip.name}</p>
          <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
            Organized by {detail.members.find((m) => m.role === "owner")?.displayName ?? "the owner"} · {detail.members.filter((m) => m.status === "active").length} members · {formatDateRange(detail.trip.startDate, detail.trip.endDate)}
          </p>
        </div>
        <div>
          <Label htmlFor="share-link">Invite link</Label>
          <div className="flex gap-2">
            <Input id="share-link" readOnly value={link} onFocus={(e) => e.target.select()} />
            <Button variant="soft" onClick={copy} aria-label="Copy invite link" className="shrink-0">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
          </div>
        </div>
        {qr && (
          <div className="flex flex-col items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code to join ${detail.trip.name}`} className="h-44 w-44 rounded-xl border border-line bg-brand-lime p-2" />
            <p className="text-[12px] text-muted">Scan to join this trip on another device.</p>
          </div>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noreferrer" className="block">
          <Button className="w-full">Share on WhatsApp</Button>
        </a>
        <p className="text-[12px] leading-relaxed text-muted">Friends sign in (or create an account) and join automatically. No financial details go in the share text.</p>
      </div>
    </Modal>
  );
}

/* ------------------------------ Edit trip modal ------------------------------ */
function EditTripModal({ open, onClose, detail, onSaved }: { open: boolean; onClose: () => void; detail: TripDetail; onSaved: () => void }) {
  const { toast } = useToast();
  const { trip } = detail;
  const [name, setName] = useState(trip.name);
  const [destination, setDestination] = useState(trip.destination);
  const [description, setDescription] = useState(trip.description);
  const [tripType, setTripType] = useState(trip.tripType);
  const [emoji, setEmoji] = useState(trip.emoji);
  const [startDate, setStartDate] = useState(trip.startDate?.slice(0, 10) ?? "");
  const [endDate, setEndDate] = useState(trip.endDate?.slice(0, 10) ?? "");
  const [budget, setBudget] = useState(trip.budgetMinor > 0 ? String(trip.budgetMinor / 100) : "");
  const [status, setStatus] = useState<TripStatus>(trip.status);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(trip.name);
    setDestination(trip.destination);
    setDescription(trip.description);
    setTripType(trip.tripType);
    setEmoji(trip.emoji);
    setStartDate(trip.startDate?.slice(0, 10) ?? "");
    setEndDate(trip.endDate?.slice(0, 10) ?? "");
    setBudget(trip.budgetMinor > 0 ? String(trip.budgetMinor / 100) : "");
    setStatus(trip.status);
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function save() {
    setErr(null);
    if (!name.trim()) {
      setErr("Trip name is required.");
      return;
    }
    let budgetMinor = 0;
    try {
      budgetMinor = budget.trim() ? parseAmountToMinor(budget) : 0;
    } catch {
      setErr("Enter a valid budget amount.");
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setErr("The end date cannot be before the start date.");
      return;
    }
    setSaving(true);
    try {
      await apiPatch<TripDetail>(`/api/trips/${trip.id}`, {
        name: name.trim(),
        destination: destination.trim(),
        description: description.trim(),
        tripType,
        emoji: emoji || "🌴",
        startDate: startDate || null,
        endDate: endDate || null,
        budgetMinor,
        status,
      });
      toast(status === "completed" || status === "settled" ? "Trip updated. Financial planning era activated." : "Trip updated.");
      onSaved();
      onClose();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Edit trip" subtitle="Only owners and admins can change these details." maxWidth="max-w-lg">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_84px]">
          <div>
            <Label htmlFor="edit-name">Trip name</Label>
            <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </div>
          <div>
            <Label htmlFor="edit-emoji">Emoji</Label>
            <Input id="edit-emoji" value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} className="text-center text-xl" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="edit-destination">Destination</Label>
            <Input id="edit-destination" value={destination} onChange={(e) => setDestination(e.target.value)} maxLength={80} />
          </div>
          <div>
            <Label htmlFor="edit-type">Trip type</Label>
            <Select id="edit-type" value={tripType} onChange={(e) => setTripType(e.target.value)}>
              {TRIP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </div>
          <div>
            <Label htmlFor="edit-start">Start date</Label>
            <Input id="edit-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="edit-end">End date</Label>
            <Input id="edit-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="edit-budget">Trip budget ({trip.baseCurrency})</Label>
            <Input id="edit-budget" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" />
          </div>
          <div>
            <Label htmlFor="edit-status">Status</Label>
            <Select id="edit-status" value={status} onChange={(e) => setStatus(e.target.value as TripStatus)}>
              <option value="upcoming">Upcoming</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="settled">Settled</option>
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="edit-desc">Description</Label>
          <Textarea id="edit-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className="min-h-[70px]" />
        </div>
        {err && <p className="text-sm text-brand-coral" role="alert">{err}</p>}
        <div className="flex gap-3">
          <Button variant="soft" className="flex-1" onClick={onClose}>Cancel</Button>
          <Button className="flex-1" onClick={save} loading={saving}>Save changes</Button>
        </div>
      </div>
    </Modal>
  );
}
