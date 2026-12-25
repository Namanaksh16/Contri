"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Moon, QrCode, Sun, Trophy, Upload } from "lucide-react";
import { extractUpiIdFromText } from "@/components/auth/UpiSetupModal";
import { Avatar, Badge, Button, Card, FieldError, Input, Label, Progress, Select, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { EnableNotificationsCard } from "@/components/notifications/EnableNotificationsCard";
import { useToast, useTheme } from "@/components/providers";
import { clearFetchCache, useFetch } from "@/hooks/useApi";
import { apiPatch, apiPost, errorMessage } from "@/lib/client/api";
import { CURRENCIES, formatMoney } from "@/lib/calculations/money";
import { AVATAR_EMOJIS, MEMBER_COLORS, levelForXp } from "@/lib/constants/categories";
import { ACHIEVEMENTS, RARITY_STYLE } from "@/lib/achievements";

interface MeResponse {
  user: {
    id: string; fullName: string; username: string; email: string; bio: string; favoriteEmoji: string;
    defaultCurrency: string; avatarColor: string; upiId?: string | null; xp: number; isDemo: boolean; level: { level: number; title: string; current: number; next: number; progress: number };
  };
  stats: {
    trips: number; ownedTrips: number; expensesByUser: number; totalExpensesRecorded: number; achievementsUnlocked: number;
    favoriteCategory: string | null; favoriteDestination: string | null; gamesWon: number; settlementsConfirmedByUser: number;
    byCurrency: Record<string, { spendingMinor: number; settledMinor: number; paidMinor: number }>;
    tripCount: number; activeTripCount: number;
  };
  achievements: { code: string; unlockedAt: string }[];
}

export function ProfileClient() {
  const { toast } = useToast();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const { data, loading, error, reload } = useFetch<MeResponse>("/api/users/me");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [favoriteEmoji, setFavoriteEmoji] = useState("😎");
  const [defaultCurrency, setDefaultCurrency] = useState("INR");
  const [avatarColor, setAvatarColor] = useState("#8B5CF6");
  const [upiId, setUpiId] = useState("");
  const [upiQr, setUpiQr] = useState<string | null>(null);
  const upiFileRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tripUpdates, setTripUpdates] = useState(true);
  const [funNudges, setFunNudges] = useState(true);
  const [prefSaving, setPrefSaving] = useState(false);

  useEffect(() => {
    apiPatch<{ tripUpdates: boolean; funNudges: boolean }>("/api/push/preferences", {})
      .then((res) => {
        setTripUpdates(res.data.tripUpdates);
        setFunNudges(res.data.funNudges);
      })
      .catch(() => {});
  }, []);

  async function togglePref(field: "tripUpdates" | "funNudges", value: boolean) {
    if (field === "tripUpdates") setTripUpdates(value);
    else setFunNudges(value);
    setPrefSaving(true);
    try {
      await apiPatch("/api/push/preferences", { [field]: value });
      toast("Notification preferences saved.");
    } catch (err) {
      if (field === "tripUpdates") setTripUpdates(!value);
      else setFunNudges(!value);
      toast(errorMessage(err), "error");
    } finally {
      setPrefSaving(false);
    }
  }

  useEffect(() => {
    if (!data) return;
    setFullName(data.user.fullName);
    setUsername(data.user.username);
    setBio(data.user.bio);
    setFavoriteEmoji(data.user.favoriteEmoji);
    setDefaultCurrency(data.user.defaultCurrency);
    setAvatarColor(data.user.avatarColor);
    setUpiId(data.user.upiId ?? "");
  }, [data]);

  useEffect(() => {
    const id = upiId.trim();
    if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(id)) {
      setUpiQr(null);
      return;
    }
    let active = true;
    const upiUrl = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent(fullName || "Contri User")}&cu=${defaultCurrency || "INR"}`;
    import("qrcode")
      .then((mod) => mod.toDataURL(upiUrl, { width: 280, margin: 1, color: { dark: "#101014", light: "#FFFFFF" } }))
      .then((url) => { if (active) setUpiQr(url); })
      .catch(() => { if (active) setUpiQr(null); });
    return () => { active = false; };
  }, [upiId, fullName, defaultCurrency]);

  async function save() {
    setFormError(null);
    if (fullName.trim().length < 2) {
      setFormError("Enter your full name.");
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase())) {
      setFormError("Username must be 3-20 characters: letters, numbers or underscore.");
      return;
    }
    const trimmedUpi = upiId.trim();
    if (trimmedUpi && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(trimmedUpi)) {
      setFormError("Enter a valid UPI ID like name@bank.");
      return;
    }
    setSaving(true);
    try {
      await apiPatch("/api/users/me", {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
        favoriteEmoji,
        defaultCurrency,
        avatarColor,
        upiId: trimmedUpi,
      });
      toast("Profile updated.");
      reload();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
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

  if (loading) return <div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-64" /></div>;
  if (error || !data) return <p className="text-sm text-brand-coral">{error ?? "Could not load your profile."}</p>;

  const { user, stats } = data;
  const level = user.level ?? levelForXp(user.xp);
  const unlocked = new Map(data.achievements.map((a) => [a.code, a]));
  const featured = ACHIEVEMENTS.filter((a) => unlocked.has(a.code)).slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="relative overflow-hidden">
        <div aria-hidden className="absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-brand-purple/50 via-brand-blue/35 to-brand-pink/40" />
        <div className="relative pt-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <Avatar name={user.fullName} color={avatarColor} emoji={favoriteEmoji} size="xl" />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-3xl font-black">{user.fullName}</h1>
              <p className="text-sm text-muted">@{user.username} · {user.email}</p>
              {user.bio && <p className="mt-1 text-sm">{user.bio}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge tone="purple">Level {level.level} · {level.title}</Badge>
                <Badge tone="lime">{user.xp} XP</Badge>
                {user.isDemo && <Badge tone="amber">Demo mode · simulated</Badge>}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="soft" size="sm" onClick={toggleTheme}>
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {theme === "dark" ? "Light mode" : "Dark mode"}
              </Button>
              <Button variant="outline" size="sm" onClick={logout}><LogOut className="h-4 w-4" /> Log out</Button>
            </div>
          </div>
          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-xs text-muted">
              <span>Level {level.level} progress</span>
              <span>{level.next > 0 ? `${level.next} XP to level ${level.level + 1}` : "Top level reached"}</span>
            </div>
            <Progress value={level.progress} tone="lime" className="h-3" />
          </div>
        </div>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Total trips", value: String(stats.trips) },
          { label: "Expenses recorded", value: String(stats.totalExpensesRecorded) },
          { label: "Achievements", value: String(stats.achievementsUnlocked) },
          { label: "Mini-game wins", value: String(stats.gamesWon) },
          { label: "Favorite category", value: stats.favoriteCategory ?? "—" },
          { label: "Favorite destination", value: stats.favoriteDestination ?? "—" },
          { label: "Trips organised", value: String(stats.ownedTrips) },
          { label: "Payments confirmed", value: String(stats.settlementsConfirmedByUser) },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{s.label}</p>
            <p className="mt-1 truncate font-display text-lg font-bold">{s.value}</p>
          </Card>
        ))}
      </div>

      {/* Financial totals per currency */}
      <Card>
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Your money totals (per currency, never combined)</p>
        {Object.keys(stats.byCurrency).length === 0 ? (
          <p className="text-sm text-muted">No financial activity yet. Join a trip to see totals here.</p>
        ) : (
          <div className="space-y-3">
            {Object.entries(stats.byCurrency).map(([cur, t]) => (
              <div key={cur} className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-2xl bg-surface-3/60 px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Personal spending ({cur})</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums">{formatMoney(t.spendingMinor, cur)}</p>
                </div>
                <div className="rounded-2xl bg-surface-3/60 px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Amount paid ({cur})</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums">{formatMoney(t.paidMinor, cur)}</p>
                </div>
                <div className="rounded-2xl bg-surface-3/60 px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-muted">Amount settled ({cur})</p>
                  <p className="mt-0.5 font-display text-lg font-bold tabular-nums">{formatMoney(t.settledMinor, cur)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-[11px] text-muted">Individual financial statistics stay private. Other members only see your name, avatar and trip balances.</p>
      </Card>

      {/* Featured achievements */}
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted"><Trophy className="h-4 w-4 text-brand-lime" /> Badge showcase</p>
          <Link href="/achievements" className="text-xs font-bold text-brand-lime hover:underline">Explore achievements →</Link>
        </div>
        {featured.length === 0 ? (
          <p className="text-sm text-muted">Every legend starts somewhere. Create a trip to unlock your first badge.</p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
            {featured.map((a) => {
              const r = RARITY_STYLE[a.rarity];
              return (
                <div key={a.code} className="rounded-2xl bg-surface-3/60 p-3 text-center">
                  <span className={`mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br text-2xl ${r.ring}`} aria-hidden>{a.icon}</span>
                  <p className="mt-1.5 truncate text-xs font-bold">{a.name}</p>
                  <p className={`mt-1 text-[9px] font-bold uppercase tracking-wide ${r.chip.split(" ")[1] ?? ""}`}>{r.label}</p>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Edit profile */}
      <Card>
        <p className="mb-4 font-display text-xl font-bold">Edit profile</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="p-name">Full name</Label>
            <Input id="p-name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={60} />
          </div>
          <div>
            <Label htmlFor="p-username">Username</Label>
            <Input id="p-username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} maxLength={20} />
          </div>
          <div>
            <Label htmlFor="p-currency">Default currency</Label>
            <Select id="p-currency" value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>Favorite emoji</Label>
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_EMOJIS.slice(0, 10).map((e) => (
                <button key={e} type="button" onClick={() => setFavoriteEmoji(e)} aria-pressed={favoriteEmoji === e} className={`grid h-9 w-9 place-items-center rounded-xl text-lg transition ${favoriteEmoji === e ? "bg-brand-lime text-ink" : "bg-surface-3 hover:bg-surface-3/70"}`}>{e}</button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label>Avatar colour</Label>
            <div className="flex flex-wrap gap-2">
              {MEMBER_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setAvatarColor(c)} aria-label={`Avatar colour ${c}`} aria-pressed={avatarColor === c} className={`h-9 w-9 rounded-full transition ${avatarColor === c ? "ring-2 ring-brand-lime ring-offset-2 ring-offset-surface-2" : ""}`} style={{ background: c }} />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="p-bio">Bio</Label>
            <Textarea id="p-bio" value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Serial snack sponsor. Recovering overspender." maxLength={160} className="min-h-[70px]" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="p-upi">UPI ID (optional, for receiving settlements)</Label>
            <div className="flex gap-2">
              <Input
                id="p-upi"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="name@okicici"
                autoComplete="off"
              />
              <input
                ref={upiFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const Detector = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => { detect(s: ImageBitmap): Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector;
                  if (!Detector) {
                    setFormError("QR image reading isn't supported in this browser. Type your UPI ID above.");
                    return;
                  }
                  try {
                    const bitmap = await createImageBitmap(file);
                    const codes = await new Detector({ formats: ["qr_code"] }).detect(bitmap);
                    bitmap.close?.();
                    const extracted = extractUpiIdFromText(codes.find((c) => c.rawValue)?.rawValue ?? "");
                    if (!extracted) {
                      setFormError("Could not find a valid UPI ID in that QR image.");
                      return;
                    }
                    setFormError(null);
                    setUpiId(extracted);
                    toast("UPI ID extracted from QR code!");
                  } catch {
                    setFormError("Could not read that QR image.");
                  }
                }}
              />
              <Button type="button" variant="soft" onClick={() => upiFileRef.current?.click()} title="Extract UPI ID from QR screenshot">
                <Upload className="h-4 w-4" /> Scan QR
              </Button>
            </div>
            {upiQr && (
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface-3/60 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={upiQr} alt="Your UPI QR code" className="h-20 w-20 rounded-xl bg-white p-1" />
                <div className="text-xs text-muted">
                  <p className="flex items-center gap-1 font-semibold text-fg"><QrCode className="h-3.5 w-3.5 text-brand-lime" /> {upiId.trim()}</p>
                  <p className="mt-0.5">Live UPI QR preview. Save profile to store it.</p>
                </div>
              </div>
            )}
          </div>
        </div>
        <FieldError>{formError}</FieldError>
        <Button className="mt-4" onClick={save} loading={saving}>Save profile</Button>
      </Card>

      {/* Notification settings */}
      <Card className="space-y-4">
        <p className="font-display text-xl font-bold">Push notifications</p>
        <EnableNotificationsCard compact />
        <div className="divide-y divide-line">
          <div className="flex items-center justify-between gap-4 py-3">
            <div>
              <p className="text-sm font-semibold">Trip updates</p>
              <p className="text-xs text-muted">New expenses, chat messages, settlement requests &amp; confirmations</p>
            </div>
            <Toggle checked={tripUpdates} onChange={(v) => togglePref("tripUpdates", v)} label="Trip updates" />
          </div>
          <div className="flex items-center justify-between gap-4 pt-3">
            <div>
              <p className="text-sm font-semibold">Fun nudges</p>
              <p className="text-xs text-muted">Playful evening reminders (max 3 per week, never about amounts)</p>
            </div>
            <Toggle checked={funNudges} onChange={(v) => togglePref("funNudges", v)} label="Fun nudges" />
          </div>
        </div>
      </Card>
    </div>
  );
}
