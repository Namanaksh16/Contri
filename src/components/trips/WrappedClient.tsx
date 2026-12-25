"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Download, FileText, Share2, X } from "lucide-react";
import { AvatarStack, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { useFetch } from "@/hooks/useApi";
import { buildWrapped } from "@/lib/wrapped";
import { formatMoney } from "@/lib/calculations/money";
import { formatDateRange } from "@/lib/utils";
import type { TripDetail } from "@/types/api";

type WrappedMode = "private" | "group" | "social";

const BACKGROUNDS = [
  "linear-gradient(160deg,#101014 0%,#2b1a5e 55%,#8B5CF6 100%)",
  "linear-gradient(160deg,#101014 0%,#0e3b52 55%,#4B8BFF 100%)",
  "linear-gradient(160deg,#101014 0%,#5c2140 55%,#FF647C 100%)",
  "linear-gradient(160deg,#101014 0%,#4d5c10 55%,#C6FF3D 100%)",
  "linear-gradient(160deg,#101014 0%,#5c46a8 55%,#FF8FD8 100%)",
  "linear-gradient(160deg,#101014 0%,#7a4a0c 55%,#FFB020 100%)",
  "linear-gradient(160deg,#101014 0%,#1f2a5e 55%,#8B5CF6 100%)",
];

export function WrappedClient() {
  const params = useParams<{ tripId: string }>();
  const tripId = params.tripId;
  const { toast } = useToast();
  const { data: detail, loading, error } = useFetch<TripDetail>(tripId ? `/api/trips/${tripId}` : null);
  const [mode, setMode] = useState<WrappedMode>("private");
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  const stats = useMemo(() => (detail ? buildWrapped(detail, detail.currentMemberId) : null), [detail]);

  const slides = useMemo(() => {
    if (!detail || !stats) return [];
    const currency = stats.currency;
    const fmt = (m: number) => formatMoney(m, currency);
    const hideMoney = mode === "social";
    const list: { key: string; bg: string; node: React.ReactNode }[] = [];

    // 1. Intro
    list.push({
      key: "intro",
      bg: BACKGROUNDS[0],
      node: (
        <>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-paper/70">Contri Wrapped ✨</p>
          <h1 className="mt-4 font-display text-4xl font-black leading-[1.05] sm:text-6xl">{stats.tripName}</h1>
          <p className="mt-6 whitespace-pre-line font-display text-xl font-semibold leading-relaxed text-paper/90 sm:text-2xl">
            {stats.memberCount} friend{stats.memberCount === 1 ? "" : "s"}.{"\n"}{stats.days} day{stats.days === 1 ? "" : "s"}.{"\n"}{stats.expenseCount} expense{stats.expenseCount === 1 ? "" : "s"}.{"\n"}Countless memories.
          </p>
          <p className="mt-6 text-sm text-paper/70">{hideMoney ? "Let's relive the trip." : "Let's see where all your money disappeared."}</p>
        </>
      ),
    });

    // 2. Total damage
    list.push({
      key: "total",
      bg: BACKGROUNDS[1],
      node: (
        <>
          <p className="text-sm font-semibold text-paper/75">Together, you spent…</p>
          {hideMoney ? (
            <p className="mt-4 font-display text-4xl font-black">A whole lot of memories ✨</p>
          ) : (
            <p className="mt-4 font-display text-5xl font-black tabular-nums sm:text-7xl">{fmt(stats.totalMinor)}</p>
          )}
          <p className="mt-6 text-lg text-paper/80">Well, at least you had fun.</p>
        </>
      ),
    });

    // 3. Personal spending
    list.push({
      key: "personal",
      bg: BACKGROUNDS[2],
      node: (
        <>
          <p className="text-sm font-semibold text-paper/75">{stats.memberName}&apos;s share of the adventure</p>
          {hideMoney ? (
            <p className="mt-4 font-display text-4xl font-black">Priceless moments</p>
          ) : (
            <>
              <p className="mt-4 font-display text-5xl font-black tabular-nums sm:text-7xl">{fmt(stats.personalShareMinor)}</p>
              <p className="mt-6 text-lg text-paper/80">That&apos;s {fmt(stats.personalPerDayMinor)} per day.</p>
              <p className="mt-2 text-xs text-paper/60">Calculated from your actual expense shares, not the simple group average.</p>
            </>
          )}
        </>
      ),
    });

    // 4. Categories
    if (stats.categories.length > 0) {
      let acc = 0;
      const stops = stats.categories.map((c) => {
        const start = acc;
        acc += c.percent;
        return `${c.color} ${start}% ${acc}%`;
      });
      if (acc < 100) stops.push(`#22222c ${acc}% 100%`);
      list.push({
        key: "categories",
        bg: BACKGROUNDS[3],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">Where did the money go?</p>
            <div className="mx-auto mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-center sm:gap-8">
              <div className="relative h-44 w-44 shrink-0 rounded-full sm:h-52 sm:w-52" style={{ background: `conic-gradient(${stops.join(", ")})` }} role="img" aria-label="Spending by category donut chart">
                <div className="absolute inset-6 grid place-items-center rounded-full bg-ink/85 text-center">
                  <span className="font-display text-lg font-black">{stats.categories[0].emoji}</span>
                </div>
              </div>
              <ul className="w-full max-w-xs space-y-2 text-sm">
                {stats.categories.slice(0, 6).map((c) => (
                  <li key={c.name} className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="min-w-0 flex-1 truncate text-paper/90">{c.emoji} {c.name}</span>
                    <span className="font-display font-bold tabular-nums">{c.percent}%</span>
                    {!hideMoney && <span className="w-20 text-right text-xs text-paper/60 tabular-nums">{fmt(c.amountMinor)}</span>}
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-6 text-center text-lg text-paper/80">Apparently, {stats.categories[0].name.toLowerCase()} was a major personality trait.</p>
          </>
        ),
      });
    }

    // 5. Biggest expense
    if (stats.biggest) {
      list.push({
        key: "biggest",
        bg: BACKGROUNDS[4],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">Your most expensive moment…</p>
            <p className="mt-4 text-6xl" aria-hidden>{stats.biggest.emoji}</p>
            <h2 className="mt-3 font-display text-3xl font-black sm:text-5xl">{stats.biggest.title}</h2>
            {!hideMoney && <p className="mt-4 font-display text-4xl font-black tabular-nums text-brand-lime sm:text-5xl">{fmt(stats.biggest.amountMinor)}</p>}
            <p className="mt-6 text-lg text-paper/80">Luxury was clearly a priority.</p>
          </>
        ),
      });
    }

    // 6. Busiest day
    if (stats.busiestDay) {
      const dayNum = stats.startDate ? Math.max(1, Math.round((new Date(`${stats.busiestDay.date}T00:00:00`).getTime() - new Date(`${stats.startDate.slice(0, 10)}T00:00:00`).getTime()) / 86_400_000) + 1) : null;
      list.push({
        key: "busiest",
        bg: BACKGROUNDS[5],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">The busiest day</p>
            <h2 className="mt-4 font-display text-3xl font-black leading-tight sm:text-5xl">{dayNum ? `Day ${dayNum}` : new Date(`${stats.busiestDay.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long" })} was absolutely chaotic.</h2>
            <div className="mt-6 flex justify-center gap-4">
              <div className="rounded-2xl bg-ink/40 px-6 py-4 text-center backdrop-blur">
                <p className="font-display text-3xl font-black">{stats.busiestDay.count}</p>
                <p className="text-xs font-semibold uppercase tracking-wider text-paper/70">Expenses</p>
              </div>
              {!hideMoney && (
                <div className="rounded-2xl bg-ink/40 px-6 py-4 text-center backdrop-blur">
                  <p className="font-display text-3xl font-black tabular-nums">{fmt(stats.busiestDay.amountMinor)}</p>
                  <p className="text-xs font-semibold uppercase tracking-wider text-paper/70">Spent</p>
                </div>
              )}
            </div>
            <p className="mt-6 text-lg text-paper/80">Your wallets needed a vacation after that.</p>
          </>
        ),
      });
    }

    // 7. Squad awards
    if (stats.awards.length > 0) {
      list.push({
        key: "awards",
        bg: BACKGROUNDS[6],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">The squad awards</p>
            <h2 className="mt-1 font-display text-3xl font-black sm:text-4xl">Certified legends.</h2>
            <ul className="mx-auto mt-5 grid max-h-[52vh] w-full max-w-xl gap-2.5 overflow-y-auto text-left">
              {stats.awards.map((a) => (
                <li key={a.title} className="flex items-center gap-3 rounded-2xl bg-ink/40 px-4 py-3 backdrop-blur">
                  <span className="text-2xl" aria-hidden>{a.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-base font-bold">{a.title} — {a.memberName}</p>
                    <p className="text-xs text-paper/70">{a.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-paper/60">Awards celebrate contributions only. Money owed is never a reason for an award.</p>
          </>
        ),
      });
    }

    // 8. Fun facts
    if (stats.facts.length > 0) {
      list.push({
        key: "facts",
        bg: BACKGROUNDS[1],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">Fun facts from your real trip data</p>
            <ul className="mx-auto mt-5 w-full max-w-xl space-y-2.5 text-left">
              {stats.facts.filter((f) => !hideMoney || !/₹|spent|expens/i.test(f)).slice(0, 8).map((f) => (
                <li key={f} className="flex items-start gap-3 rounded-2xl bg-ink/40 px-4 py-3 text-sm backdrop-blur">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-lime" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-paper/60">Every fact comes from recorded data. Nothing is invented.</p>
          </>
        ),
      });
    }

    // 9. Budget (skipped when no budget)
    if (stats.budget && !hideMoney) {
      const b = stats.budget;
      list.push({
        key: "budget",
        bg: BACKGROUNDS[3],
        node: (
          <>
            <p className="text-sm font-semibold text-paper/75">Money saved</p>
            <div className="mx-auto mt-5 w-full max-w-sm space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-ink/40 px-4 py-3 backdrop-blur">
                <span className="text-sm text-paper/75">Planned budget</span>
                <span className="font-display font-bold tabular-nums">{fmt(b.budgetMinor)}</span>
              </div>
              <div className="flex items-center justify-between rounded-2xl bg-ink/40 px-4 py-3 backdrop-blur">
                <span className="text-sm text-paper/75">Actual spending</span>
                <span className="font-display font-bold tabular-nums">{fmt(b.spentMinor)}</span>
              </div>
              <div className={`flex items-center justify-between rounded-2xl px-4 py-3 backdrop-blur ${b.under ? "bg-brand-lime/25" : "bg-brand-coral/25"}`}>
                <span className="text-sm font-semibold">{b.under ? "Under budget by" : "Over budget by"}</span>
                <span className="font-display text-xl font-black tabular-nums">{fmt(Math.abs(b.diffMinor))}</span>
              </div>
            </div>
            <p className="mt-6 text-lg text-paper/85">{b.under ? "Financially responsible? Unexpected." : "Budget said no. The squad said yes."}</p>
          </>
        ),
      });
    }

    // 10. Settlement recap
    list.push({
      key: "settlement",
      bg: BACKGROUNDS[0],
      node: (
        <>
          <p className="text-sm font-semibold text-paper/75">Settlement recap</p>
          <h2 className="mt-2 font-display text-3xl font-black leading-tight sm:text-4xl">From complicated calculations to simple payments.</h2>
          {!hideMoney && (
            <div className="mt-6 flex justify-center gap-3">
              <div className="rounded-2xl bg-ink/40 px-5 py-4 text-center backdrop-blur">
                <p className="font-display text-3xl font-black">{stats.settlement.originalCount}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-paper/70">Original obligations</p>
              </div>
              <div className="rounded-2xl bg-brand-lime/25 px-5 py-4 text-center backdrop-blur">
                <p className="font-display text-3xl font-black text-brand-lime">{stats.settlement.simplifiedCount}</p>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-paper/70">Simplified payments</p>
              </div>
            </div>
          )}
          {!hideMoney && stats.settlement.savedCount > 0 && (
            <p className="mt-4 text-lg text-paper/85">{stats.settlement.savedCount} unnecessary transaction{stats.settlement.savedCount === 1 ? "" : "s"} avoided.</p>
          )}
          <p className="mt-4 text-sm text-paper/75">
            {stats.settlement.fullySettled
              ? "Everyone is settled up. Zero debts. Maximum vibes. 🎉"
              : `${stats.settlement.settledMembers} of ${stats.settlement.totalMembers} members are settled so far.`}
          </p>
          {!stats.settlement.fullySettled && mode !== "social" && !hideMoney && (
            <Link href={`/trips/${tripId}?tab=settle`} className="mt-4 inline-block">
              <Button variant="soft" size="sm">Open Settle Up</Button>
            </Link>
          )}
        </>
      ),
    });

    // 11. Final memory card
    list.push({
      key: "final",
      bg: BACKGROUNDS[2],
      node: (
        <>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-paper/70">Contri Wrapped ✨</p>
          <h2 className="mt-3 font-display text-3xl font-black sm:text-5xl">{stats.tripName}</h2>
          <p className="mt-1 text-sm text-paper/80">{stats.destination || "Somewhere fun"} · {formatDateRange(stats.startDate, stats.endDate)} · {stats.days} day{stats.days === 1 ? "" : "s"}</p>
          {detail && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <AvatarStack members={detail.members.filter((m) => m.status === "active")} max={8} size="md" />
              <span className="text-xs font-semibold text-paper/80">{stats.memberCount} member{stats.memberCount === 1 ? "" : "s"}</span>
            </div>
          )}
          <div className="mx-auto mt-4 grid w-full max-w-md grid-cols-2 gap-2 text-left text-xs">
            <div className="rounded-2xl bg-ink/40 px-3 py-2.5 backdrop-blur">
              <p className="font-bold uppercase tracking-wide text-paper/60">Memories</p>
              <p className="mt-0.5 font-display text-base font-bold">{stats.expenseCount} expense{stats.expenseCount === 1 ? "" : "s"} logged</p>
            </div>
            <div className="rounded-2xl bg-ink/40 px-3 py-2.5 backdrop-blur">
              <p className="font-bold uppercase tracking-wide text-paper/60">Squad awards</p>
              <p className="mt-0.5 truncate font-display text-base font-bold">{stats.awards[0]?.title ?? "Certified legends"} · {stats.awards[0]?.memberName ?? stats.memberName}</p>
            </div>
          </div>
          {stats.awards.length > 1 && (
            <p className="mt-2 text-xs text-paper/75">{stats.awards.slice(1, 4).map((a) => `${a.icon} ${a.title}: ${a.memberName}`).join(" · ")}</p>
          )}
          <p className="mt-5 whitespace-pre-line font-display text-xl font-bold leading-snug sm:text-2xl">The money is gone.{"\n"}The memories are priceless. ❤️</p>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.2em] text-paper/60">Contri · Good trips. Bad decisions. Clear accounts.</p>
          {mode === "social" && <p className="mt-2 text-[11px] text-paper/60">Social mode: financial details are hidden.</p>}
        </>
      ),
    });

    return list;
  }, [detail, stats, mode, tripId]);

  const go = useCallback((delta: number) => {
    setIndex((i) => Math.min(Math.max(i + delta, 0), Math.max(slides.length - 1, 0)));
  }, [slides.length]);

  async function downloadImage() {
    if (!detail || !stats) return;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1920);
    grad.addColorStop(0, "#101014");
    grad.addColorStop(0.6, "#2b1a5e");
    grad.addColorStop(1, "#8B5CF6");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = "#C6FF3D";
    ctx.fillRect(80, 80, 120, 12);
    ctx.fillStyle = "#F8F8FA";
    ctx.textAlign = "center";
    ctx.font = "700 34px sans-serif";
    ctx.fillText("CONTRI WRAPPED ✨", 540, 260);
    ctx.font = "900 84px sans-serif";
    const name = stats.tripName.length > 16 ? stats.tripName.slice(0, 15) + "…" : stats.tripName;
    ctx.fillText(name, 540, 400);
    ctx.font = "500 36px sans-serif";
    ctx.fillStyle = "rgba(248,248,250,0.85)";
    ctx.fillText(`${stats.destination || "Somewhere fun"} · ${stats.days} day${stats.days === 1 ? "" : "s"}`, 540, 470);
    ctx.fillText(`${stats.memberCount} friend${stats.memberCount === 1 ? "" : "s"} · ${stats.expenseCount} expense${stats.expenseCount === 1 ? "" : "s"}`, 540, 530);
    ctx.fillStyle = "rgba(248,248,250,0.75)";
    ctx.font = "600 32px sans-serif";
    ctx.fillText(detail.members.filter((m) => m.status === "active").map((m) => m.displayName).join("  ·  ").slice(0, 64), 540, 700);
    ctx.fillStyle = "#F8F8FA";
    ctx.font = "800 64px sans-serif";
    ctx.fillText("The money is gone.", 540, 960);
    ctx.fillText("The memories are priceless. ❤️", 540, 1040);
    if (stats.budget && mode !== "social") {
      ctx.font = "600 36px sans-serif";
      ctx.fillStyle = "#C6FF3D";
      ctx.fillText(stats.budget.under ? `Under budget by ${formatMoney(Math.abs(stats.budget.diffMinor), stats.currency)}` : `Over budget by ${formatMoney(Math.abs(stats.budget.diffMinor), stats.currency)}`, 540, 1180);
    }
    ctx.fillStyle = "rgba(248,248,250,0.7)";
    ctx.font = "600 30px sans-serif";
    ctx.fillText("CONTRI", 540, 1740);
    ctx.font = "400 26px sans-serif";
    ctx.fillText("Good trips. Bad decisions. Clear accounts.", 540, 1790);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) {
      toast("Could not create the image.", "error");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contri-wrapped-${stats.tripName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Story card downloaded (1080 × 1920).");
  }

  async function downloadPdf() {
    if (!stats) return;
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const currency = stats.currency;
      const fmt = (m: number) => formatMoney(m, currency);
      doc.setFontSize(24);
      doc.text(`Contri Wrapped — ${stats.tripName}`, 48, 72);
      doc.setFontSize(12);
      const lines = [
        `${stats.destination || "Somewhere fun"} · ${formatDateRange(stats.startDate, stats.endDate)} · ${stats.days} day(s)`,
        `${stats.memberCount} members · ${stats.expenseCount} expenses`,
        "",
        `Total spent: ${fmt(stats.totalMinor)}`,
        `${stats.memberName}'s share: ${fmt(stats.personalShareMinor)} (${fmt(stats.personalPerDayMinor)} per day)`,
        ...stats.categories.map((c) => `${c.name}: ${c.percent}% (${fmt(c.amountMinor)})`),
        "",
        stats.biggest ? `Biggest expense: ${stats.biggest.title} — ${fmt(stats.biggest.amountMinor)}` : "",
        stats.budget ? `Budget: ${fmt(stats.budget.budgetMinor)} · Spent: ${fmt(stats.budget.spentMinor)} · ${stats.budget.under ? "Under" : "Over"} by ${fmt(Math.abs(stats.budget.diffMinor))}` : "",
        `Payments: ${stats.settlement.originalCount} obligations simplified to ${stats.settlement.simplifiedCount} payments`,
        "",
        "Squad awards:",
        ...stats.awards.map((a) => `${a.title} — ${a.memberName} (${a.detail})`),
        "",
        ...stats.facts,
        "",
        "The money is gone. The memories are priceless.",
        "Generated with Contri — Good trips. Bad decisions. Clear accounts.",
      ].filter((l) => l !== undefined);
      let y = 110;
      for (const line of lines) {
        const wrapped = doc.splitTextToSize(line, 500) as string[];
        for (const w of wrapped) {
          if (y > 800) {
            doc.addPage();
            y = 60;
          }
          doc.text(w, 48, y);
          y += 18;
        }
      }
      doc.save(`contri-wrapped-${stats.tripName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`);
      toast("PDF downloaded.");
    } catch {
      toast("Could not build the PDF.", "error");
    }
  }

  async function share() {
    if (!stats) return;
    const text =
      mode === "social"
        ? `✨ ${stats.tripName} — ${stats.memberCount} friends, ${stats.days} days, ${stats.expenseCount} expenses, countless memories. The money is gone, the memories are priceless. ❤️ #ContriWrapped`
        : `✨ ${stats.tripName} — Contri Wrapped is here. Total: ${formatMoney(stats.totalMinor, stats.currency)}. The money is gone, the memories are priceless. ❤️`;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: `Contri Wrapped — ${stats.tripName}`, text });
        return;
      } catch { /* user cancelled */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  }

  if (loading) return <div className="mx-auto max-w-md space-y-4 py-10"><Skeleton className="h-96 rounded-[32px]" /><Skeleton className="h-12" /></div>;
  if (error || !detail || !stats) {
    return <EmptyState emoji="✨" title="Wrapped is not available" hint={error ?? "Open a trip first."} action={<Link href="/dashboard"><Button>Back to dashboard</Button></Link>} />;
  }

  if (!started) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="relative overflow-hidden border-0 p-0">
          <div className="p-6 text-paper sm:p-10" style={{ background: BACKGROUNDS[0] }}>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-paper/70">Contri Wrapped ✨</p>
            <h1 className="mt-3 font-display text-4xl font-black leading-tight sm:text-5xl">{stats.tripName}</h1>
            <p className="mt-3 max-w-md text-sm text-paper/80">
              An interactive recap of your trip built only from what actually happened: {stats.expenseCount} expense{stats.expenseCount === 1 ? "" : "s"}, {stats.days} day{stats.days === 1 ? "" : "s"} and {stats.memberCount} friend{stats.memberCount === 1 ? "" : "s"}.
            </p>
          </div>
          <div className="space-y-3 p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Choose your Wrapped</p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {([
                { id: "private", title: "Private Wrapped", desc: "Just for you, with your personal share." },
                { id: "group", title: "Group Wrapped", desc: "Full recap for the squad." },
                { id: "social", title: "Social Media Wrapped", desc: "Hides all money details by default." },
              ] as { id: WrappedMode; title: string; desc: string }[]).map((m) => (
                <button
                  key={m.id}
                  onClick={() => setMode(m.id)}
                  aria-pressed={mode === m.id}
                  className={`rounded-2xl border p-4 text-left transition ${mode === m.id ? "border-brand-lime bg-brand-lime/10" : "border-line bg-surface-3/40 hover:bg-surface-3"}`}
                >
                  <p className="text-sm font-bold">{m.title}</p>
                  <p className="mt-1 text-xs text-muted">{m.desc}</p>
                </button>
              ))}
            </div>
            <Button className="mt-2 w-full" size="lg" onClick={() => { setIndex(0); setStarted(true); }}>
              {mode === "social" ? "Play Social Wrapped" : "Play Wrapped"}
            </Button>
            <Link href={`/trips/${tripId}`} className="block text-center text-xs font-semibold text-muted hover:text-fg">Back to trip</Link>
          </div>
        </Card>
      </div>
    );
  }

  const slide = slides[Math.min(index, slides.length - 1)];
  const isFinal = slide.key === "final";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col overflow-hidden text-paper" style={{ background: slide.bg }}>
      {/* Progress bars */}
      <div className="flex gap-1.5 px-4 pb-2 pt-[max(env(safe-area-inset-top),14px)]">
        {slides.map((s, i) => (
          <button key={s.key} onClick={() => setIndex(i)} aria-label={`Go to slide ${i + 1}`} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20">
            <span className="block h-full rounded-full bg-brand-lime transition-all" style={{ width: i < index ? "100%" : i === index ? "100%" : "0%" }} />
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between px-4 py-2 text-xs font-semibold text-paper/70">
        <span>{index + 1} / {slides.length} · {mode === "social" ? "Social mode" : mode === "group" ? "Group Wrapped" : "Private Wrapped"}</span>
        <Link href={`/trips/${tripId}`} aria-label="Close Wrapped" className="rounded-xl bg-white/10 p-2 text-paper transition hover:bg-white/20"><X className="h-4 w-4" /></Link>
      </div>

      {/* Slide */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-y-auto px-5 text-center sm:px-10"
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          touchX.current = null;
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={slide.key}
            initial={{ opacity: 0, y: 26, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.99 }}
            transition={{ duration: 0.28 }}
            className="w-full max-w-2xl py-6"
          >
            {slide.node}
          </motion.div>
        </AnimatePresence>
        {/* Tap zones */}
        <button className="absolute inset-y-0 left-0 hidden w-1/4 sm:block" onClick={() => go(-1)} aria-label="Previous slide" tabIndex={-1} />
        <button className="absolute inset-y-0 right-0 hidden w-1/4 sm:block" onClick={() => go(1)} aria-label="Next slide" tabIndex={-1} />
      </div>

      {/* Footer controls */}
      <div className="border-t border-white/10 bg-ink/30 px-4 pb-[max(env(safe-area-inset-bottom),14px)] pt-3 backdrop-blur">
        {isFinal ? (
          <div className="mx-auto grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-3">
            <Button size="sm" variant="primary" onClick={downloadImage}><Download className="h-3.5 w-3.5" /> Download Image</Button>
            <Button size="sm" variant="soft" onClick={downloadPdf}><FileText className="h-3.5 w-3.5" /> Download PDF</Button>
            <a href={`https://wa.me/?text=${encodeURIComponent(mode === "social" ? `✨ ${stats.tripName} — Contri Wrapped. The money is gone, the memories are priceless. ❤️` : `✨ ${stats.tripName} — Contri Wrapped is here! Total damage: ${formatMoney(stats.totalMinor, stats.currency)}.`)}`} target="_blank" rel="noreferrer">
              <Button size="sm" variant="soft" className="w-full">WhatsApp</Button>
            </a>
            <Button size="sm" variant="soft" onClick={share}><Share2 className="h-3.5 w-3.5" /> Share</Button>
            <Button size="sm" variant="soft" onClick={() => { setIndex(0); }}>Replay Wrapped</Button>
            <Link href="/trips/new"><Button size="sm" variant="soft" className="w-full">Create Another Trip</Button></Link>
          </div>
        ) : (
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <Button size="sm" variant="soft" onClick={() => go(-1)} disabled={index === 0}>Back</Button>
            <p className="hidden text-xs text-paper/60 sm:block">Swipe or tap to continue</p>
            <Button size="sm" onClick={() => go(1)}>Next</Button>
          </div>
        )}
      </div>
    </div>
  );
}

