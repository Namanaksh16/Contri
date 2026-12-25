"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight, BarChart3, Check, ChevronDown, Gamepad2, HandCoins, ReceiptText, ScanLine, Sparkles, Split, Trophy, Wallet, Zap,
} from "lucide-react";
import { Avatar, Button, Card, Sticker } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney } from "@/lib/calculations/money";

const STICKERS = [
  { emoji: "✈️", className: "left-[4%] top-[12%]", rot: -12, delay: 0 },
  { emoji: "🎒", className: "right-[6%] top-[8%]", rot: 10, delay: 0.4 },
  { emoji: "🍕", className: "left-[10%] bottom-[14%]", rot: 8, delay: 0.8 },
  { emoji: "📸", className: "right-[10%] bottom-[20%]", rot: -8, delay: 0.2 },
  { emoji: "💰", className: "left-[2%] top-[52%]", rot: 6, delay: 1.1 },
  { emoji: "☕", className: "right-[2%] top-[46%]", rot: -10, delay: 0.6 },
  { emoji: "🎟️", className: "left-[22%] top-[4%]", rot: -16, delay: 0.9 },
  { emoji: "🧳", className: "right-[24%] bottom-[4%]", rot: 14, delay: 0.3 },
];

const CHAOS = [
  { name: "Rahul", color: "#FF647C", text: "Bro how much do I owe you?" },
  { name: "Aryan", color: "#8B5CF6", text: "Wait who paid for petrol?" },
  { name: "Priya", color: "#FF8FD8", text: "Didn't I already pay?" },
  { name: "Ananya", color: "#4B8BFF", text: "Someone make an Excel sheet." },
];

const FEATURES = [
  { icon: Split, title: "Split it your way", text: "Equal, exact amounts, percentages, shares, selected friends or full item-wise bills.", tone: "bg-brand-purple/20 text-violet-300" },
  { icon: HandCoins, title: "Fewest payments", text: "Smart netting turns a mess of IOUs into the smallest practical set of payments.", tone: "bg-brand-lime/15 text-brand-lime" },
  { icon: Sparkles, title: "Contri Wrapped", text: "An interactive story of your trip: total damage, biggest splurge, squad awards and more.", tone: "bg-brand-pink/15 text-pink-300" },
  { icon: Gamepad2, title: "Fun Zone", text: "Spin the Squad, Guess the Bill, Trip Trivia and six more games. Game points never touch balances.", tone: "bg-brand-blue/15 text-sky-300" },
  { icon: BarChart3, title: "Analytics that make sense", text: "Category donut, daily spend, member contributions, heatmap and plain-English insights.", tone: "bg-brand-purple/20 text-violet-300" },
  { icon: ScanLine, title: "Quick Contri ⚡", text: "Type “Rahul ne 2000 dinner ke diye” and get an editable expense preview in seconds.", tone: "bg-brand-lime/15 text-brand-lime" },
  { icon: Wallet, title: "Budget guardian", text: "Set trip, daily and category budgets. Get friendly alerts at 50, 75, 90 and 100 percent.", tone: "bg-brand-amber/15 text-amber-300" },
  { icon: ReceiptText, title: "Receipts & reports", text: "Attach receipts, then export a CSV or PDF trip report that matches the backend math exactly.", tone: "bg-brand-pink/15 text-pink-300" },
  { icon: Trophy, title: "Achievements & XP", text: "Earn badges for real activity, level up from Rookie Traveller to CEO of Hisab Kitab.", tone: "bg-brand-blue/15 text-sky-300" },
];

const STEPS = [
  { n: "01", emoji: "🧳", title: "Create a trip", text: "Name it, pick a vibe, set a budget. Goa Gone Wild or Friday Night Dinner, both work." },
  { n: "02", emoji: "🧾", title: "Add your squad and expenses", text: "Friends without accounts can join too. Log bills as they happen, split any way." },
  { n: "03", emoji: "🤝", title: "Settle up without drama", text: "See exactly who pays whom. Record, confirm, done. Then enjoy your trip recap." },
];

const FAQS = [
  { q: "Do my friends need an account to join a trip?", a: "No. Add them by name, and they get a colourful avatar and their own balance. When they create a Contri account later, they can claim their guest profile." },
  { q: "How does Contri decide who pays whom?", a: "Contri calculates each member's net balance from all shared expenses and confirmed settlements. Then it nets the balances and suggests payments, starting with the largest debtor and the largest creditor. For small groups it also checks for an exact minimum-transaction plan." },
  { q: "What if two friends split a bill, not everyone?", a: "Select only the participants. Six splitting methods are supported: equal, exact amount, percentage, shares, selected members only, and item-wise with taxes, tips and discounts." },
  { q: "Does recording a payment change my balance?", a: "Only after the receiver confirms it. A pending payment is shown separately and never counts as settled money." },
  { q: "Does Contri hold or move my money?", a: "No. Contri tracks who owes whom. A UPI link or QR simply opens your UPI app with the amount filled in. You pay outside Contri, and the payment is confirmed by the receiver." },
  { q: "Are the games connected to real balances?", a: "Never. Fun Zone games only award XP and bragging rights. Game results never create or change any money obligation." },
];

type PreviewStep = "expense" | "plan" | "settled";

const PREVIEW_MEMBERS = [
  { id: "m1", name: "Aryan", color: "#8B5CF6", emoji: "😎" },
  { id: "m2", name: "Rahul", color: "#FF647C", emoji: "🧢" },
  { id: "m3", name: "Ananya", color: "#4B8BFF", emoji: "🌸" },
  { id: "m4", name: "Rohan", color: "#C6FF3D", emoji: "🐸" },
  { id: "m5", name: "Priya", color: "#FF8FD8", emoji: "🎧" },
];
const PREVIEW_EXPENSES = [
  { title: "Beachside Resort", emoji: "🏨", amountMinor: 1_500_000, paidBy: "Aryan" },
  { title: "Train Tickets", emoji: "🚆", amountMinor: 500_000, paidBy: "Rahul" },
  { title: "Dinner at Beach Cafe", emoji: "🍕", amountMinor: 300_000, paidBy: "Priya" },
  { title: "Scooter Rentals", emoji: "🚕", amountMinor: 200_000, paidBy: "Rohan" },
];
const PREVIEW_PLAN = [
  { from: "Ananya", to: "Aryan", amountMinor: 550_000 },
  { from: "Rohan", to: "Aryan", amountMinor: 500_000 },
  { from: "Priya", to: "Aryan", amountMinor: 150_000 },
  { from: "Rahul", to: "Aryan", amountMinor: 100_000 },
];

export default function LandingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [demoLoading, setDemoLoading] = useState(false);
  const [float, setFloat] = useState(0);
  const [previewStep, setPreviewStep] = useState<PreviewStep>("expense");
  const reduced = useReducedMotion();

  async function tryDemo() {
    setDemoLoading(true);
    try {
      await apiPost("/api/auth/demo");
      toast("Demo mode on. Four sample trips are ready.");
      router.push("/dashboard");
    } catch (err) {
      toast(errorMessage(err), "error");
      setDemoLoading(false);
    }
  }

  const totalPreview = PREVIEW_EXPENSES.reduce((s, e) => s + e.amountMinor, 0);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      {/* glow blobs */}
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-brand-purple/25 blur-[130px]" />
      <div aria-hidden className="pointer-events-none absolute right-[-160px] top-[420px] h-[420px] w-[420px] rounded-full bg-brand-lime/10 blur-[110px]" />

      {/* ---------------- Navigation ---------------- */}
      <header className="sticky top-0 z-50 border-b border-line/60 glass">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5" aria-label="Main navigation">
          <Link href="/" className="flex items-center gap-2.5 font-display text-xl font-bold">
            <span className="grid h-9 w-9 place-items-center rounded-2xl bg-brand-lime text-lg text-ink -rotate-6">C</span>
            Contri
          </Link>
          <div className="hidden items-center gap-7 text-sm font-medium text-muted md:flex">
            <a href="#features" className="transition hover:text-fg">Features</a>
            <a href="#how-it-works" className="transition hover:text-fg">How it works</a>
            <a href="#faq" className="transition hover:text-fg">FAQ</a>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/login">
              <Button variant="ghost" size="sm">Sign In</Button>
            </Link>
            <Link href="/signup">
              <Button size="sm">Get Started</Button>
            </Link>
          </div>
        </nav>
      </header>

      {/* ---------------- Hero ---------------- */}
      <section className="relative mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-20 lg:pb-24">
        {STICKERS.map((s, i) => (
          <span
            key={i}
            aria-hidden
            className={`floaty absolute hidden text-3xl sm:block md:text-4xl ${s.className}`}
            style={{ ["--rot" as string]: `${s.rot}deg`, animationDelay: `${s.delay}s` }}
          >
            {s.emoji}
          </span>
        ))}
        <div className="relative mx-auto max-w-3xl text-center">
          <Sticker className="mb-6" rotate={-3}>✨ Good trips. Bad decisions. Clear accounts.</Sticker>
          <h1 className="font-display text-[2.75rem] font-bold leading-[1.02] sm:text-6xl md:text-7xl">
            Trips end.
            <br />
            <span className="text-gradient">Friendships shouldn&apos;t.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Split bills, track expenses and settle up without the awkward WhatsApp conversations.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/signup" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto">
                Start a Trip <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Button size="lg" variant="outline" className="w-full sm:w-auto" onClick={tryDemo} loading={demoLoading}>
              Try a Demo
            </Button>
          </div>
          <p className="mt-4 text-xs text-muted">No account needed for the demo. Your sandbox is private to you.</p>
        </div>

        {/* Interactive preview */}
        <div className="mx-auto mt-14 max-w-4xl">
          <Card className="relative overflow-hidden rounded-[28px] p-0">
            <div className="flex flex-col gap-0 md:flex-row">
              <div className="flex-1 border-b border-line p-5 sm:p-6 md:border-b-0 md:border-r">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">Live preview</p>
                    <h2 className="font-display text-xl font-bold">Goa Gone Wild 🌴</h2>
                  </div>
                  <div className="flex -space-x-2">
                    {PREVIEW_MEMBERS.map((m) => (
                      <Avatar key={m.id} name={m.name} color={m.color} emoji={m.emoji} size="sm" />
                    ))}
                  </div>
                </div>
                <ul className="space-y-2.5">
                  {PREVIEW_EXPENSES.map((e, i) => (
                    <motion.li
                      key={e.title}
                      initial={false}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-center justify-between rounded-2xl bg-surface-3/70 px-3.5 py-3"
                    >
                      <span className="flex items-center gap-3">
                        <span className="grid h-9 w-9 place-items-center rounded-xl bg-surface-2 text-lg">{e.emoji}</span>
                        <span>
                          <span className="block text-sm font-semibold">{e.title}</span>
                          <span className="block text-xs text-muted">Paid by {e.paidBy}</span>
                        </span>
                      </span>
                      <span className="font-display font-bold tabular-nums">{formatMoney(e.amountMinor)}</span>
                      <span className="sr-only">Expense {i + 1}</span>
                    </motion.li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-brand-lime/10 px-4 py-3">
                  <span className="text-sm font-semibold text-brand-lime">Total so far</span>
                  <span className="font-display text-lg font-bold tabular-nums text-brand-lime">{formatMoney(totalPreview)}</span>
                </div>
              </div>

              <div className="flex-1 p-5 sm:p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">Settle up</p>
                <h3 className="mt-1 font-display text-xl font-bold">
                  {previewStep === "expense" && "Who owes whom?"}
                  {previewStep === "plan" && "4 payments, not 20."}
                  {previewStep === "settled" && "NO MORE DEBTS! 🎉"}
                </h3>
                <div className="mt-4">
                  {previewStep === "expense" && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
                      {PREVIEW_MEMBERS.slice(0, 4).map((m) => (
                        <div key={m.id} className="flex items-center gap-3 rounded-2xl bg-surface-3/70 px-3.5 py-2.5">
                          <Avatar name={m.name} color={m.color} emoji={m.emoji} size="sm" />
                          <span className="text-sm font-medium">{m.name}</span>
                          <span className="ml-auto h-2 w-24 overflow-hidden rounded-full bg-fg/10">
                            <span className="block h-full rounded-full bg-brand-purple" style={{ width: `${70 + ((float + m.id.charCodeAt(1)) % 25)}%` }} />
                          </span>
                        </div>
                      ))}
                      <p className="pt-1 text-xs text-muted">Tap through to see Contri simplify the payments.</p>
                    </motion.div>
                  )}
                  {previewStep === "plan" && (
                    <motion.ul initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-2.5">
                      {PREVIEW_PLAN.map((p) => (
                        <li key={p.from} className="flex items-center justify-between rounded-2xl bg-surface-3/70 px-3.5 py-3 text-sm">
                          <span className="font-semibold">{p.from}</span>
                          <span className="text-brand-lime">→</span>
                          <span className="font-semibold">{p.to}</span>
                          <span className="font-display font-bold tabular-nums">{formatMoney(p.amountMinor)}</span>
                        </li>
                      ))}
                    </motion.ul>
                  )}
                  {previewStep === "settled" && (
                    <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center justify-center rounded-2xl bg-brand-lime/10 px-4 py-10 text-center">
                      <span className="text-5xl">🎉</span>
                      <p className="mt-3 font-display text-xl font-bold">Friendship restored successfully.</p>
                      <p className="mt-1 text-sm text-muted">Everyone is officially financially free.</p>
                    </motion.div>
                  )}
                </div>
                <Button
                  className="mt-5 w-full"
                  variant={previewStep === "settled" ? "soft" : "primary"}
                  onClick={() => {
                    const next: PreviewStep = previewStep === "expense" ? "plan" : previewStep === "plan" ? "settled" : "expense";
                    setPreviewStep(next);
                    setFloat((f) => f + 7);
                  }}
                >
                  {previewStep === "expense" && "Settle it up"}
                  {previewStep === "plan" && "Mark as paid"}
                  {previewStep === "settled" && "Replay preview"}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* ---------------- WhatsApp chaos ---------------- */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <Sticker rotate={2} className="mb-5">🫠 Sound familiar?</Sticker>
            <h2 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
              Still calculating expenses in your WhatsApp group?
            </h2>
            <p className="mt-4 max-w-lg text-muted">
              Somebody paid. Somebody forgot. Somebody&apos;s cousin&apos;s friend covered the cab. After a week, nobody knows who owes what.
            </p>
            <div className="mt-7 rounded-[24px] border border-line bg-surface-2 p-5">
              <p className="text-sm font-semibold text-brand-lime">Contri fixes that in three taps.</p>
              <p className="mt-1.5 text-sm text-muted">
                Every expense is logged with who paid and who took part. Contri calculates exact shares, nets the balances and tells everyone who pays whom. Highest accuracy, lowest drama.
              </p>
            </div>
          </div>
          <div className="relative">
            <div className="mx-auto max-w-md space-y-3 rounded-[28px] border border-line bg-surface-2 p-4">
              <div className="flex items-center gap-2.5 border-b border-line pb-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-lime text-ink">💬</span>
                <div>
                  <p className="text-sm font-bold">Goa Squad 🌴</p>
                  <p className="text-[11px] text-muted">5 members · typing… forever</p>
                </div>
              </div>
              {CHAOS.map((m, i) => (
                <motion.div
                  key={m.name}
                  initial={false}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.1 }}
                  className="flex items-end gap-2"
                >
                  <Avatar name={m.name} color={m.color} size="sm" />
                  <div className="rounded-2xl rounded-bl-md bg-surface-3 px-3.5 py-2.5 text-sm">
                    <span className="mb-0.5 block text-[11px] font-bold" style={{ color: m.color }}>{m.name}</span>
                    {m.text}
                  </div>
                </motion.div>
              ))}
              <div className="flex items-center justify-between rounded-2xl border border-dashed border-line px-3.5 py-2.5 text-xs text-muted">
                <span>Read 47 times. Resolved 0 times.</span>
                <span aria-hidden>💀</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <div className="mb-10 text-center">
          <Sticker rotate={-2}>🧭 Three steps</Sticker>
          <h2 className="mt-5 font-display text-3xl font-bold sm:text-4xl">From chaos to clear accounts.</h2>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          {STEPS.map((s) => (
            <Card key={s.n} className="relative overflow-hidden">
              <span className="absolute right-4 top-3 font-display text-5xl font-bold text-fg/5">{s.n}</span>
              <span className="text-4xl" aria-hidden>{s.emoji}</span>
              <h3 className="mt-4 font-display text-xl font-bold">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{s.text}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------- Features ---------------- */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
        <div className="mb-10 text-center">
          <Sticker rotate={2}>🎁 The good stuff</Sticker>
          <h2 className="mt-5 font-display text-3xl font-bold sm:text-4xl">Built for trips, not spreadsheets.</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">Everything a group needs to spend together and stay friends after.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="group transition-transform duration-200 hover:-translate-y-1">
              <span className={`inline-grid h-11 w-11 place-items-center rounded-2xl ${f.tone}`}>
                <f.icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.text}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* ---------------- Product demo band ---------------- */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="relative overflow-hidden rounded-[32px] border border-line bg-gradient-to-br from-brand-purple/25 via-surface-2 to-brand-blue/20 p-6 sm:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-2">
            <div>
              <Sticker rotate={-3}>👀 Take a look</Sticker>
              <h2 className="mt-5 font-display text-3xl font-bold sm:text-4xl">See your trip in full colour.</h2>
              <p className="mt-3 max-w-md text-muted">
                Open the demo and explore four ready-made trips: an active Goa getaway, a fully settled Manali trip, an upcoming Jaipur plan and a chaotic Friday dinner with item-wise splits. Add expenses, record payments, play games and watch your Contri Wrapped.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Button size="lg" onClick={tryDemo} loading={demoLoading}>
                  Try a Demo <ArrowRight className="h-4 w-4" />
                </Button>
                <Link href="/signup">
                  <Button size="lg" variant="outline" className="w-full sm:w-auto">Create a real account</Button>
                </Link>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { title: "Total trip expenses", value: "₹35,000", sub: "8 expenses · 5 friends", tone: "text-fg" },
                { title: "You will receive", value: "+₹13,000", sub: "Aryan · green means receive", tone: "text-brand-lime" },
                { title: "Fewest payments", value: "4 transfers", sub: "Ananya → Aryan ₹5,500", tone: "text-fg" },
                { title: "Budget used", value: "70%", sub: "₹15,000 still left", tone: "text-amber-300" },
              ].map((stat) => (
                <div key={stat.title} className="rounded-[22px] border border-line bg-surface-2/80 p-4 backdrop-blur">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{stat.title}</p>
                  <p className={`mt-1.5 font-display text-2xl font-bold ${stat.tone}`}>{stat.value}</p>
                  <p className="mt-1 text-xs text-muted">{stat.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-16">
        <div className="mb-8 text-center">
          <Sticker rotate={-2}>❓ Good questions</Sticker>
          <h2 className="mt-5 font-display text-3xl font-bold sm:text-4xl">FAQ</h2>
        </div>
        <div className="space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="group rounded-[22px] border border-line bg-surface-2 px-5 py-4 open:bg-surface-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {f.q}
                <ChevronDown className="h-4 w-4 shrink-0 text-muted transition group-open:rotate-180" aria-hidden />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ---------------- Final CTA ---------------- */}
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-[32px] bg-brand-lime p-8 text-center text-ink sm:p-12">
          <h2 className="font-display text-3xl font-bold sm:text-5xl">Your next trip deserves clear accounts.</h2>
          <p className="mx-auto mt-3 max-w-lg text-ink/75">Start free in under a minute. Bring the squad. Leave the spreadsheet.</p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/signup">
              <Button size="lg" variant="dark">Start a Trip <ArrowRight className="h-4 w-4" /></Button>
            </Link>
            <Button size="lg" variant="outline" className="border-ink/30 text-ink hover:bg-ink/10" onClick={tryDemo} loading={demoLoading}>
              Try a Demo
            </Button>
          </div>
        </div>
      </section>

      {/* ---------------- Footer ---------------- */}
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 font-display text-lg font-bold">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-lime text-ink -rotate-6">C</span>
              Contri
            </p>
            <p className="mt-2 max-w-xs text-sm text-muted">Good trips. Bad decisions. Clear accounts.</p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <a href="#features" className="hover:text-fg">Features</a>
            <a href="#how-it-works" className="hover:text-fg">How it works</a>
            <a href="#faq" className="hover:text-fg">FAQ</a>
            <Link href="/login" className="hover:text-fg">Sign In</Link>
            <Link href="/signup" className="hover:text-fg">Get Started</Link>
          </div>
        </div>
        <p className="pb-8 text-center text-xs text-muted">Made for friends who split bills and adventures. Contri tracks who owes whom — it never holds or moves your money.</p>
      </footer>
    </div>
  );
}
