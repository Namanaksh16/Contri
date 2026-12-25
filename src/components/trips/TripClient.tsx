"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Check, Copy, MapPin, Pencil, Share2, Sparkles } from "lucide-react";
import { AvatarStack, Badge, Button, Card, EmptyState, Input, Label, Modal, Select, Skeleton, Textarea } from "@/components/ui/primitives";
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
  { id: "overview", label: "Overview" },
  { id: "expenses", label: "Expenses" },
  { id: "balances", label: "Balances" },
  { id: "settle", label: "Settle Up" },
  { id: "members", label: "Members" },
  { id: "chat", label: "Chat" },
  { id: "analytics", label: "Analytics" },
  { id: "games", label: "Games" },
  { id: "achievements", label: "Achievements" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const STATUS_TONE: Record<string, "lime" | "blue" | "purple" | "pink" | "neutral"> = {
  active: "lime", upcoming: "blue", completed: "purple", settled: "pink",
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
  const [showJoinPush, setShowJoinPush] = useState(() => searchParams.get("joined") === "1");
  const handledAction = useRef(false);

  const goTab = useCallback((next: string) => {
    if (!TABS.some((t) => t.id === next)) return;
    setTab(next as TabId);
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
        <Skeleton className="h-48" />
        <Skeleton className="h-12" />
        <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-64" /><Skeleton className="h-64 lg:col-span-2" /></div>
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
      {/* Header */}
      <Card className="overflow-hidden p-0">
        <div className="relative p-5 sm:p-7" style={{ background: coverGradient(trip.cover) }}>
          <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/35 to-ink/10" />
          <div className="relative text-paper">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS_TONE[trip.status] ?? "neutral"} className="bg-ink/50 text-paper backdrop-blur">
                    {trip.status === "settled" ? "Settled" : trip.status.charAt(0).toUpperCase() + trip.status.slice(1)}
                  </Badge>
                  <Badge className="bg-ink/50 text-paper backdrop-blur">{trip.tripType}</Badge>
                  {trip.isArchived && <Badge className="bg-ink/50 text-paper backdrop-blur">Archived</Badge>}
                </div>
                <h1 className="mt-2 break-words font-display text-3xl font-black leading-tight sm:text-4xl">{trip.emoji} {trip.name}</h1>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-paper/90">
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {trip.destination || "Destination not set"}</span>
                  <span>{formatDateRange(trip.startDate, trip.endDate)}</span>
                  <span>{currency}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="soft" className="bg-ink/50 text-paper backdrop-blur hover:bg-ink/70" onClick={() => setShareOpen(true)}>
                  <Share2 className="h-3.5 w-3.5" /> Invite / Share
                </Button>
                <Button size="sm" variant="soft" className="bg-ink/50 text-paper backdrop-blur hover:bg-ink/70" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit trip
                </Button>
                <Link href={`/trips/${trip.id}/wrapped`}>
                  <Button size="sm" className="bg-brand-lime text-ink"><Sparkles className="h-3.5 w-3.5" /> Wrapped</Button>
                </Link>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <AvatarStack members={detail.members.filter((m) => m.status === "active")} max={6} size="md" />
              <span className="rounded-full bg-ink/50 px-3 py-1 text-xs font-semibold backdrop-blur">{detail.members.filter((m) => m.status === "active").length} members</span>
              <Link href="/dashboard" className="text-xs font-semibold text-paper/80 underline-offset-2 hover:underline">← All trips</Link>
            </div>
          </div>
        </div>
        {/* Tabs */}
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-t border-line bg-surface-2 p-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => goTab(t.id)}
              className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition ${tab === t.id ? "bg-brand-lime text-ink" : "text-muted hover:bg-surface-3 hover:text-fg"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Card>

      {trip.description && tab === "overview" && <p className="-mt-1 px-1 text-sm text-muted">{trip.description}</p>}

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

      {/* Tab content */}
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

      {/* Floating add expense button */}
      {canAdd && tab !== "settle" && tab !== "chat" && (
        <button
          onClick={() => openAdd(false)}
          className="fixed bottom-28 right-5 z-30 flex h-14 items-center gap-2 rounded-full bg-brand-lime px-5 font-display text-sm font-bold text-ink shadow-[0_16px_36px_-12px_rgba(198,255,61,0.9)] transition active:scale-95 lg:bottom-8"
          aria-label="Add an expense"
        >
          <span className="text-lg leading-none">＋</span> Add Expense
        </button>
      )}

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
          mod.toDataURL(res.data.url, { width: 440, margin: 1, color: { dark: "#101014", light: "#C6FF3D" } }),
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
    <Modal open={open} onClose={onClose} title="Invite your squad" subtitle="Anyone with this link or QR code can sign in and automatically join this trip." maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="rounded-2xl bg-surface-3/60 p-4">
          <p className="font-display text-lg font-bold">{detail.trip.emoji} {detail.trip.name}</p>
          <p className="mt-0.5 text-xs text-muted">
            Organized by {detail.members.find((m) => m.role === "owner")?.displayName ?? "the owner"} · {detail.members.filter((m) => m.status === "active").length} members · {formatDateRange(detail.trip.startDate, detail.trip.endDate)}
          </p>
        </div>
        <div>
          <Label htmlFor="share-link">Invite link</Label>
          <div className="flex gap-2">
            <Input id="share-link" readOnly value={link} onFocus={(e) => e.target.select()} />
            <Button variant="soft" onClick={copy} aria-label="Copy invite link">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
          </div>
        </div>
        {qr && (
          <div className="flex flex-col items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code to join ${detail.trip.name}`} className="h-44 w-44 rounded-2xl border border-line bg-brand-lime p-2" />
            <p className="text-xs text-muted">Scan to join this trip on another device.</p>
          </div>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noreferrer" className="block">
          <Button className="w-full">Share on WhatsApp</Button>
        </a>
        <p className="text-[11px] text-muted">Friends sign in (or create an account) and are added as members automatically. No financial details are included in the share text.</p>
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

