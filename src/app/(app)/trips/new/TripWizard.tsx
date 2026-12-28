"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Dices, Plus, Trash2 } from "lucide-react";
import { Avatar, Button, Card, Input, Label, Select, Textarea, Toggle } from "@/components/ui/primitives";
import { EnableNotificationsCard } from "@/components/notifications/EnableNotificationsCard";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage, ApiClientError } from "@/lib/client/api";
import { enqueueOfflineTrip } from "@/lib/client/offline-queue";
import { CURRENCIES, formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import { AVATAR_EMOJIS, COVER_OPTIONS, DEFAULT_SETTINGS, FUN_NICKNAMES, MEMBER_COLORS, TRIP_TYPES, coverGradient } from "@/lib/constants/categories";
import { tripDays } from "@/lib/calculations/budget-engine";
import type { TripDetail } from "@/types/api";
import type { TripSettings } from "@/types";

const EXAMPLES = ["Goa Gone Wild 🌴", "Manali Madness 🏔️", "College Farewell 🎓", "Mumbai Diaries 🌃", "The Broke Backpackers 🎒"];
const STEPS = ["Trip details", "Add members", "Trip settings", "Review & create"];
const EMOJI_SUGGESTIONS = ["🌴", "🏔️", "🎓", "🌃", "🎒", "🍕", "🎉", "🚗", "✈️", "🏖️"];

interface DraftMember {
  displayName: string;
  emoji: string;
  nickname?: string;
}

export default function TripWizardPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [created, setCreated] = useState<TripDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Step 1
  const [durationMode, setDurationMode] = useState<"single" | "overnight">("overnight");
  const [meetupTime, setMeetupTime] = useState("");
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [description, setDescription] = useState("");
  const [cover, setCover] = useState("beach");
  const [baseCurrency, setBaseCurrency] = useState("INR");
  const [budget, setBudget] = useState("");
  const [emoji, setEmoji] = useState("🌴");
  const [tripType, setTripType] = useState("Vacation");
  // Step 2
  const [members, setMembers] = useState<DraftMember[]>([]);
  const [memberName, setMemberName] = useState("");
  const [memberEmoji, setMemberEmoji] = useState(AVATAR_EMOJIS[3]);
  const [memberNick, setMemberNick] = useState("");
  // Step 3
  const [settings, setSettings] = useState<TripSettings>({ ...DEFAULT_SETTINGS });

  const days = useMemo(() => tripDays(startDate || null, endDate || null), [startDate, endDate]);
  const memberCount = members.length + 1;
  let budgetMinor = 0;
  try { budgetMinor = budget.trim() ? parseAmountToMinor(budget) : 0; } catch { budgetMinor = 0; }
  const perPerson = budgetMinor > 0 ? Math.round(budgetMinor / memberCount) : 0;
  const perPersonPerDay = budgetMinor > 0 ? Math.round(budgetMinor / memberCount / days) : 0;

  function validateStep1(): string | null {
    if (!name.trim()) return "Give your trip a name.";
    if (startDate && endDate && endDate < startDate) return "The end date cannot be before the start date.";
    try { if (budget.trim()) parseAmountToMinor(budget); } catch { return "Enter a valid budget amount."; }
    return null;
  }

  function addMember() {
    const n = memberName.trim();
    if (!n) return;
    if (members.some((m) => m.displayName.toLowerCase() === n.toLowerCase())) {
      toast(`${n} is already on the list.`, "error");
      return;
    }
    setMembers((list) => [...list, { displayName: n, emoji: memberEmoji, nickname: memberNick.trim() || undefined }]);
    setMemberName("");
    setMemberNick("");
    setMemberEmoji(AVATAR_EMOJIS[(members.length + 4) % AVATAR_EMOJIS.length]);
  }

  function next() {
    setError(null);
    if (step === 0) {
      const v = validateStep1();
      if (v) { setError(v); return; }
    }
    setStep((s) => Math.min(s + 1, 3));
  }

  async function create() {
    setError(null);
    setSaving(true);
    const tripPayload = {
      name: name.trim(),
      destination: destination.trim(),
      description: description.trim(),
      tripType,
      emoji,
      cover,
      baseCurrency,
      startDate: startDate || null,
      endDate: durationMode === "single" ? (startDate || null) : (endDate || null),
      budgetMinor,
      plannedBudgetMinor: budgetMinor,
      settings: meetupTime.trim()
        ? { ...settings, pinnedPlan: meetupTime.trim() }
        : settings,
      members: members.map((m) => ({ displayName: m.displayName, emoji: m.emoji, nickname: m.nickname })),
    };
    const saveOfflineAndRedirect = () => {
      enqueueOfflineTrip({
        name: tripPayload.name,
        destination: tripPayload.destination,
        emoji: tripPayload.emoji,
        body: tripPayload,
      });
      toast("Trip saved offline! It will sync automatically when back online.", "info");
      router.push("/dashboard");
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      saveOfflineAndRedirect();
      setSaving(false);
      return;
    }
    try {
      const res = await apiPost<TripDetail>("/api/trips", tripPayload);
      setCreated(res.data);
      confetti({ particleCount: 140, spread: 90, origin: { y: 0.65 }, colors: ["#D4F568", "#164B36", "#B08A3E", "#F7F6F2"] });
      setTimeout(() => confetti({ particleCount: 80, spread: 110, origin: { y: 0.4 }, colors: ["#D4F568", "#164B36"] }), 350);
    } catch (err) {
      const isNetErr =
        err instanceof TypeError ||
        (typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "NETWORK_ERROR");
      if (typeof navigator !== "undefined" && (!navigator.onLine || isNetErr)) {
        saveOfflineAndRedirect();
        return;
      }
      setError(errorMessage(err));
      if (err instanceof ApiClientError && err.fields) setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (created) {
    const t = created.trip;
    return (
      <div className="mx-auto max-w-lg">
        <Card className="text-center">
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, -10, 10, 0] }} transition={{ type: "spring", stiffness: 260 }} className="inline-block text-6xl" aria-hidden>🚀</motion.span>
          <h1 className="mt-4 font-display text-3xl font-black">Your financially irresponsible adventure begins! 🚀</h1>
          <p className="mt-2 text-sm text-muted">
            {t.emoji} {t.name} is ready with {created.members.length} member{created.members.length === 1 ? "" : "s"}. Add the first expense and Contri will handle the math.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Button className="flex-1" onClick={() => router.push(`/trips/${t.id}`)}>Open trip</Button>
            <Button variant="soft" className="flex-1" onClick={() => router.push("/dashboard")}>Back to dashboard</Button>
          </div>
          <div className="mt-5">
            <EnableNotificationsCard compact />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">New trip</p>
        <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Plan the chaos.</h1>
        <p className="mt-1 text-sm text-muted">Four quick steps. You can change everything later.</p>
      </div>

      {/* Progress */}
      <ol className="mb-6 flex items-center gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-1.5">
            <span className={`h-1.5 rounded-full transition-all ${i < step ? "bg-brand-purple" : i === step ? "bg-brand-lime" : "bg-fg/10"}`} />
            <span className={`text-[11px] font-semibold ${i === step ? "text-fg" : "text-muted"}`}>
              {i + 1}. {s}
            </span>
          </li>
        ))}
      </ol>

      <Card className="p-5 sm:p-6">
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22 }}>
            {step === 0 && (
              <div className="space-y-4">
                <div>
                  <Label>Quick start templates</Label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { label: "Weekend Goa", emoji: "🏖️", name: "Goa Weekend", destination: "Goa", durationMode: "overnight" as const, tripType: "beach" as const, cover: "beach", budget: "15000" },
                      { label: "Mountain Road Trip", emoji: "🏔️", name: "Hill Station Drive", destination: "Manali", durationMode: "overnight" as const, tripType: "mountain" as const, cover: "mountains", budget: "20000" },
                      { label: "Flatmates Monthly", emoji: "🏠", name: "Flat Expenses", destination: "Home", durationMode: "overnight" as const, tripType: "custom" as const, cover: "city", budget: "25000" },
                      { label: "Dinner & Drinks", emoji: "🍻", name: "Squad Hangout", destination: "City", durationMode: "single" as const, tripType: "food" as const, cover: "night", budget: "4000" },
                    ].map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          setName(tpl.name);
                          setDestination(tpl.destination);
                          setDurationMode(tpl.durationMode);
                          setTripType(tpl.tripType);
                          setEmoji(tpl.emoji);
                          setCover(tpl.cover);
                          setBudget(tpl.budget);
                          if (tpl.durationMode === "single") {
                            setEndDate(startDate);
                          }
                        }}
                        className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-left text-xs font-medium transition hover:border-brand-lime/50 hover:bg-surface-3"
                      >
                        <span className="text-base">{tpl.emoji}</span>
                        <span className="truncate">{tpl.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Trip duration</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDurationMode("single");
                        if (startDate) setEndDate(startDate);
                      }}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        durationMode === "single"
                          ? "border-brand-lime bg-brand-lime/10"
                          : "border-line bg-surface-3/50 hover:bg-surface-3"
                      }`}
                    >
                      <p className="font-display text-sm font-bold">☀️ Single Day Trip</p>
                      <p className="mt-0.5 text-[11px] text-muted">Same-day hangout, event, dinner or drive</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDurationMode("overnight")}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        durationMode === "overnight"
                          ? "border-brand-lime bg-brand-lime/10"
                          : "border-line bg-surface-3/50 hover:bg-surface-3"
                      }`}
                    >
                      <p className="font-display text-sm font-bold">🌙 Overnight Trip</p>
                      <p className="mt-0.5 text-[11px] text-muted">Multi-day getaway, road trip or vacation</p>
                    </button>
                  </div>
                </div>
                <div>
                  <Label htmlFor="trip-name">Trip name *</Label>
                  <Input id="trip-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Goa Gone Wild 🌴" maxLength={80} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {EXAMPLES.map((ex) => (
                      <button key={ex} type="button" onClick={() => setName(ex)} className="rounded-full bg-surface-3 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg">{ex}</button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="trip-destination">Destination</Label>
                    <Input id="trip-destination" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Goa" maxLength={80} />
                  </div>
                  <div>
                    <Label htmlFor="trip-type">Trip type</Label>
                    <Select id="trip-type" value={tripType} onChange={(e) => setTripType(e.target.value)}>
                      {TRIP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="trip-start">{durationMode === "single" ? "Trip date" : "Start date"}</Label>
                    <Input
                      id="trip-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (durationMode === "single") setEndDate(e.target.value);
                      }}
                    />
                  </div>
                  {durationMode === "overnight" ? (
                    <div>
                      <Label htmlFor="trip-end">End date</Label>
                      <Input id="trip-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                    </div>
                  ) : (
                    <div>
                      <Label htmlFor="trip-meetup">Meetup time / spot (optional)</Label>
                      <Input
                        id="trip-meetup"
                        value={meetupTime}
                        onChange={(e) => setMeetupTime(e.target.value)}
                        placeholder="5:30 PM at Girgaon"
                        maxLength={120}
                      />
                    </div>
                  )}
                  <div>
                    <Label htmlFor="trip-currency">Trip currency</Label>
                    <Select id="trip-currency" value={baseCurrency} onChange={(e) => setBaseCurrency(e.target.value)}>
                      {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="trip-budget">Estimated budget ({baseCurrency})</Label>
                    <Input id="trip-budget" value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="50000" />
                  </div>
                </div>
                {budgetMinor > 0 && (
                  <p className="rounded-2xl bg-brand-lime/10 px-4 py-2.5 text-xs text-brand-lime">
                    {days} day{days === 1 ? "" : "s"} · {memberCount} member{memberCount === 1 ? "" : "s"} (you {members.length > 0 ? `+ ${members.length}` : "so far"}) · about {formatMoney(perPerson, baseCurrency)} per person · {formatMoney(perPersonPerDay, baseCurrency)} per person per day.
                  </p>
                )}
                <div>
                  <Label>Trip emoji</Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {EMOJI_SUGGESTIONS.map((e) => (
                      <button key={e} type="button" onClick={() => setEmoji(e)} aria-pressed={emoji === e} className={`grid h-10 w-10 place-items-center rounded-xl text-lg transition ${emoji === e ? "bg-brand-lime text-ink" : "bg-surface-3 hover:bg-surface-3/70"}`}>{e}</button>
                    ))}
                    <Input value={emoji} onChange={(e) => setEmoji(e.target.value.slice(0, 4))} className="w-16 text-center text-lg" aria-label="Custom trip emoji" />
                  </div>
                </div>
                <div>
                  <Label>Trip cover</Label>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {COVER_OPTIONS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCover(c.id)}
                        aria-pressed={cover === c.id}
                        aria-label={`${c.label} cover`}
                        className={`relative h-16 overflow-hidden rounded-2xl border-2 text-xl transition ${cover === c.id ? "border-brand-lime" : "border-transparent opacity-80 hover:opacity-100"}`}
                        style={{ background: c.gradient }}
                      >
                        <span className="absolute bottom-1 right-1.5" aria-hidden>{c.emoji}</span>
                        <span className="sr-only">{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label htmlFor="trip-desc">Description (optional)</Label>
                  <Textarea id="trip-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Beach, sun and questionable financial decisions." maxLength={400} className="min-h-[70px]" />
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <p className="text-sm text-muted">Add friends by name. They do not need an account. You (the owner) are already included.</p>
                <div className="flex items-center gap-3 rounded-2xl bg-surface-3/60 px-3.5 py-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-forest font-display text-sm font-semibold text-paper">You</span>
                  <div>
                    <p className="text-sm font-semibold">You</p>
                    <p className="text-xs text-muted">Trip owner · {EMOJI_SUGGESTIONS[0]}</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <div>
                    <Label htmlFor="member-name">Friend&apos;s name</Label>
                    <Input id="member-name" value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="e.g. Rahul" maxLength={40} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addMember(); } }} />
                  </div>
                  <div className="flex items-end">
                    <Button type="button" onClick={addMember} disabled={!memberName.trim()}><Plus className="h-4 w-4" /> Add</Button>
                  </div>
                </div>
                <div>
                  <Label>Avatar emoji</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {AVATAR_EMOJIS.map((e) => (
                      <button key={e} type="button" onClick={() => setMemberEmoji(e)} aria-pressed={memberEmoji === e} className={`grid h-9 w-9 place-items-center rounded-xl text-lg transition ${memberEmoji === e ? "bg-brand-lime text-ink" : "bg-surface-3 hover:bg-surface-3/70"}`}>{e}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label htmlFor="member-nick">Fun nickname (optional)</Label>
                  <div className="flex gap-2">
                    <Input id="member-nick" value={memberNick} onChange={(e) => setMemberNick(e.target.value)} placeholder="Late Latif" maxLength={40} />
                    <Button type="button" variant="soft" size="icon" aria-label="Suggest a nickname" onClick={() => setMemberNick(FUN_NICKNAMES[Math.floor(Math.random() * FUN_NICKNAMES.length)])}><Dices className="h-4 w-4" /></Button>
                  </div>
                </div>
                {members.length > 0 && (
                  <ul className="space-y-2">
                    {members.map((m, i) => (
                      <li key={`${m.displayName}-${i}`} className="flex items-center gap-3 rounded-2xl bg-surface-3/60 px-3.5 py-2.5">
                        <Avatar name={m.displayName} color={MEMBER_COLORS[(i + 1) % MEMBER_COLORS.length]} emoji={m.emoji} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{m.displayName}</p>
                          {m.nickname && <p className="truncate text-xs text-brand-pink">&ldquo;{m.nickname}&rdquo; · guest member</p>}
                        </div>
                        <button type="button" onClick={() => setMembers((list) => list.filter((_, idx) => idx !== i))} aria-label={`Remove ${m.displayName}`} className="rounded-lg p-1.5 text-muted hover:text-brand-coral"><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted">You can also share an invite link from the trip after creating it, so friends join with their own accounts.</p>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <p className="text-sm text-muted">Sensible defaults are on. Change anything you like.</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Toggle label="Allow unequal splits" hint="Exact, percentage, shares and item-wise" checked={settings.allowUnequalSplits} onChange={(v) => setSettings({ ...settings, allowUnequalSplits: v })} />
                  <Toggle label="Default equal splitting" hint="Pre-select equal split for new expenses" checked={settings.defaultEqualSplit} onChange={(v) => setSettings({ ...settings, defaultEqualSplit: v })} />
                  <Toggle label="Allow members to add expenses" checked={settings.allowMembersAddExpenses} onChange={(v) => setSettings({ ...settings, allowMembersAddExpenses: v })} />
                  <Toggle label="Allow members to edit their own expenses" checked={settings.allowMembersEditOwn} onChange={(v) => setSettings({ ...settings, allowMembersEditOwn: v })} />
                  <Toggle label="Enable games" hint="Fun Zone, game points never touch balances" checked={settings.gamesEnabled} onChange={(v) => setSettings({ ...settings, gamesEnabled: v })} />
                  <Toggle label="Enable achievements" checked={settings.achievementsEnabled} onChange={(v) => setSettings({ ...settings, achievementsEnabled: v })} />
                  <Toggle label="Enable budget alerts" hint="Friendly nudges at 50, 75, 90 and 100 percent" checked={settings.budgetAlerts} onChange={(v) => setSettings({ ...settings, budgetAlerts: v })} />
                  <Toggle label="Enable simplified settlements" hint="Net balances to the fewest practical payments" checked={settings.simplifiedSettlements} onChange={(v) => setSettings({ ...settings, simplifiedSettlements: v })} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="trip-visibility">Trip visibility</Label>
                    <Select id="trip-visibility" value={settings.visibility} onChange={(e) => setSettings({ ...settings, visibility: e.target.value as TripSettings["visibility"] })}>
                      <option value="invite">Invite only — members I add</option>
                      <option value="private">Private — only me and added members</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="trip-reminders">Reminder frequency</Label>
                    <Select id="trip-reminders" value={settings.reminderFrequency} onChange={(e) => setSettings({ ...settings, reminderFrequency: e.target.value as TripSettings["reminderFrequency"] })}>
                      <option value="off">Off</option>
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="relative h-36 overflow-hidden rounded-[22px] p-4" style={{ background: coverGradient(cover) }}>
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/75 to-transparent" />
                  <div className="relative flex h-full flex-col justify-end text-paper">
                    <p className="text-xs font-semibold uppercase tracking-wider text-paper/80">{tripType}</p>
                    <h2 className="font-display text-2xl font-black">{emoji} {name || "Untitled trip"}</h2>
                    <p className="text-xs text-paper/85">{destination || "Somewhere fun"} · {startDate || endDate ? `${startDate || "?"} → ${endDate || "?"}` : "Dates not set"} · {days} day{days === 1 ? "" : "s"}</p>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div className="rounded-2xl bg-surface-3/60 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Members</dt>
                    <dd className="mt-0.5 font-display text-lg font-bold">{memberCount}</dd>
                  </div>
                  <div className="rounded-2xl bg-surface-3/60 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Budget</dt>
                    <dd className="mt-0.5 truncate font-display text-lg font-bold">{budgetMinor > 0 ? formatMoney(budgetMinor, baseCurrency) : "Not set"}</dd>
                  </div>
                  <div className="rounded-2xl bg-surface-3/60 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Per person</dt>
                    <dd className="mt-0.5 truncate font-display text-lg font-bold">{budgetMinor > 0 ? formatMoney(perPerson, baseCurrency) : "—"}</dd>
                  </div>
                  <div className="rounded-2xl bg-surface-3/60 p-3">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Per day</dt>
                    <dd className="mt-0.5 truncate font-display text-lg font-bold">{budgetMinor > 0 ? formatMoney(perPersonPerDay, baseCurrency) : "—"}</dd>
                  </div>
                </dl>
                <div className="rounded-2xl border border-line p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">Squad</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className="rounded-full bg-brand-purple/20 px-3 py-1 text-xs font-semibold text-violet-200">You (owner)</span>
                    {members.map((m, i) => (
                      <span key={`${m.displayName}-${i}`} className="rounded-full bg-surface-3 px-3 py-1 text-xs font-semibold">{m.emoji} {m.displayName}{m.nickname ? ` · ${m.nickname}` : ""}</span>
                    ))}
                    {members.length === 0 && <span className="text-xs text-muted">Just you so far. Add friends on the Members tab anytime.</span>}
                  </div>
                </div>
                <div className="rounded-2xl border border-line p-4 text-xs text-muted">
                  <p className="mb-1 font-bold uppercase tracking-wider text-fg/80">Settings</p>
                  <p className="flex flex-wrap gap-x-3 gap-y-1">
                    <span>{settings.allowUnequalSplits ? "✓" : "✗"} Unequal splits</span>
                    <span>{settings.allowMembersAddExpenses ? "✓" : "✗"} Members add expenses</span>
                    <span>{settings.gamesEnabled ? "✓" : "✗"} Games</span>
                    <span>{settings.achievementsEnabled ? "✓" : "✗"} Achievements</span>
                    <span>{settings.simplifiedSettlements ? "✓" : "✗"} Simplified settlements</span>
                    <span>Reminders: {settings.reminderFrequency}</span>
                  </p>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {error && <p className="mt-4 rounded-2xl bg-brand-coral/10 px-4 py-3 text-sm text-brand-coral" role="alert">{error}</p>}

        <div className="mt-6 flex items-center justify-between gap-3">
          <Button variant="soft" onClick={() => (step === 0 ? router.push("/dashboard") : setStep((s) => s - 1))}>
            <ArrowLeft className="h-4 w-4" /> {step === 0 ? "Cancel" : "Back"}
          </Button>
          {step < 3 ? (
            <Button onClick={next}>Continue <ArrowRight className="h-4 w-4" /></Button>
          ) : (
            <Button onClick={create} loading={saving}><Check className="h-4 w-4" /> Create trip</Button>
          )}
        </div>
      </Card>
    </div>
  );
}
