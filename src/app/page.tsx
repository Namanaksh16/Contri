"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  MapPin,
  ReceiptText,
  ShieldCheck,
  Split,
  Ticket,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney } from "@/lib/calculations/money";

/* ---------- Real seeded Goa demo facts, used in the hero and charts ---------- */
const GOA_RECEIPT = [
  { title: "Beachside Resort", paidBy: "Aryan", amountMinor: 1_500_000, category: "Accommodation" },
  { title: "Train Tickets", paidBy: "Rahul", amountMinor: 500_000, category: "Train" },
  { title: "Dinner at Beach Cafe", paidBy: "Priya", amountMinor: 300_000, category: "Food & Drinks" },
  { title: "Water Sports", paidBy: "Aryan", amountMinor: 500_000, category: "Entertainment" },
];
const GOA_TOTAL = 3_500_000;
const GOA_PLAN = [
  { from: "Ananya", to: "Aryan", amountMinor: 550_000 },
  { from: "Rohan", to: "Aryan", amountMinor: 500_000 },
  { from: "Priya", to: "Aryan", amountMinor: 150_000 },
  { from: "Rahul", to: "Aryan", amountMinor: 100_000 },
];
const GOA_CATEGORIES = [
  { label: "Accommodation", amountMinor: 1_500_000 },
  { label: "Entertainment", amountMinor: 500_000 },
  { label: "Train", amountMinor: 500_000 },
  { label: "Food & Drinks", amountMinor: 300_000 },
  { label: "Shopping", amountMinor: 250_000 },
  { label: "Transportation", amountMinor: 200_000 },
  { label: "Cafe", amountMinor: 150_000 },
  { label: "Fuel", amountMinor: 100_000 },
];

const QUICK_EXAMPLES = [
  {
    phrase: "Rahul ne 2000 dinner ke diye",
    amount: "₹2,000",
    category: "Food & Drinks",
    payer: "Rahul",
    between: "Everyone in the trip",
  },
  {
    phrase: "Priya paid 1200 for pizza split between Aryan, Rahul and Priya",
    amount: "₹1,200",
    category: "Food & Drinks",
    payer: "Priya",
    participants: "Aryan, Rahul, Priya",
    between: "Aryan, Rahul, Priya",
  },
  {
    phrase: "Rohan paid 500 for a cab for himself and Ananya",
    amount: "₹500",
    category: "Transportation",
    payer: "Rohan",
    between: "Rohan, Ananya",
  },
];

const SPLIT_METHODS = [
  ["Equal", "Everyone selected pays the same share. ₹1,000 between three people becomes ₹333.34, ₹333.33 and ₹333.33 — adding up to exactly ₹1,000."],
  ["Exact amounts", "Type what each person actually owes. Contri checks that the amounts add up before it saves."],
  ["Percentage", "Split by percent, like 40 / 30 / 30. Percentages must total exactly 100%."],
  ["Shares", "Weighted shares for the friend who ordered two plates and the one who only had water."],
  ["Selected people", "Not everyone was there. Pick only the people who shared that bill."],
  ["Item-wise", "Put each dish on the bill. Add tax, tip or a discount. Each person pays for what they had."],
];

const FAQS = [
  {
    q: "Do my friends need an account to join?",
    a: "No. Add them by name as a guest. They get an avatar and their own balance. When they make a Contri account later, they can join the trip.",
  },
  {
    q: "How does Contri decide who pays whom?",
    a: "Contri works out every member's net balance from shared expenses and confirmed payments. Then it nets those balances into a short payment plan. For up to 10 members with a balance, it also runs an exact search for the fewest payments. For larger groups it uses a greedy method, which is practical but not always the mathematical minimum.",
  },
  {
    q: "Does a pending payment change my balance?",
    a: "No. Money you record as paid stays pending until the receiver confirms it. Only confirmed payments count in balances. If the receiver rejects it, the balance does not change.",
  },
  {
    q: "Does Contri hold or move my money?",
    a: "No. Contri tracks who owes whom. A UPI link or QR code opens your own payment app with the amount filled in. You pay outside Contri. The receiver then confirms the payment in Contri.",
  },
  {
    q: "What does the demo include?",
    a: "Four ready trips: an active Goa trip with five friends, a fully settled Manali trip, an upcoming Jaipur plan and a Friday dinner with item-wise and percentage splits. The demo is private to you and needs no account.",
  },
];

type Stage = "bill" | "plan" | "square";

export default function LandingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [demoLoading, setDemoLoading] = useState(false);
  const [stage, setStage] = useState<Stage>("bill");
  const [example, setExample] = useState(0);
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

  return (
    <div className="min-h-dvh bg-surface text-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-brand-forest focus:px-4 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>

      {/* ---------------- Navigation ---------------- */}
      <header className="sticky top-0 z-50 border-b border-line bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] backdrop-blur-md">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3 sm:px-8" aria-label="Main">
          <Link href="/" className="flex items-center gap-2.5" aria-label="Contri home">
            <LogoMark />
            <span className="font-display text-[21px] font-semibold tracking-tight">Contri</span>
          </Link>
          <div className="hidden items-center gap-7 text-[13px] font-medium text-muted md:flex">
            <a href="#how-it-works" className="transition-colors hover:text-fg">How it works</a>
            <a href="#quick-contri" className="transition-colors hover:text-fg">Quick Contri</a>
            <a href="#settle" className="transition-colors hover:text-fg">Settle up</a>
            <a href="#faq" className="transition-colors hover:text-fg">FAQ</a>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <Link href="/login">
              <Button variant="ghost" size="sm">Sign in</Button>
            </Link>
            <Link href="/signup">
              <Button size="sm">Start a trip</Button>
            </Link>
          </div>
        </nav>
      </header>

      <main id="main">
        {/* ---------------- Hero ---------------- */}
        <section className="relative border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-14 lg:pb-24 lg:pt-20">
            <div className="min-w-0">
              <p className="stamp border-brand-forest/60 text-brand-forest">Good trips. Bad decisions. Clear accounts.</p>
              <h1 className="mt-5 font-display text-[2.65rem] font-semibold leading-[0.98] tracking-[-0.035em] sm:text-6xl lg:text-[4.15rem]">
                Trips end.
                <br />
                <span className="text-brand-forest">Friendships shouldn&apos;t.</span>
              </h1>
              <p className="mt-6 max-w-md text-[15px] leading-relaxed text-muted sm:text-base">
                Log what you paid. Split it any way. See exactly who pays whom — with the fewest payments. Contri keeps the awkward money part off the trip.
              </p>
              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Link href="/signup" className="sm:w-auto">
                  <Button size="lg" className="w-full sm:w-auto">
                    Start a trip <ArrowRight className="h-4 w-4" aria-hidden />
                  </Button>
                </Link>
                <Button size="lg" variant="outline" className="w-full sm:w-auto" onClick={tryDemo} loading={demoLoading}>
                  Try a demo
                </Button>
              </div>
              <p className="mt-3.5 text-[13px] text-muted">No account needed for the demo. Your sandbox stays private.</p>

              <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-line pt-5">
                <div>
                  <dt className="eyebrow">Splits</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">6 ways</dd>
                </div>
                <div>
                  <dt className="eyebrow">Money math</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">Server-side</dd>
                </div>
                <div>
                  <dt className="eyebrow">Demo trips</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">4 ready</dd>
                </div>
              </dl>
            </div>

            {/* Signature hero composition: boarding pass + printed receipt + settlement */}
            <div className="relative min-w-0">
              <div className="relative mx-auto max-w-md lg:mx-0 lg:ml-auto">
                <div className="ticket overflow-hidden shadow-pop">
                  <div className="flex items-center justify-between gap-3 border-b border-dashed border-line px-5 py-4">
                    <div className="flex items-center gap-2 text-brand-forest">
                      <Ticket className="h-4 w-4" aria-hidden />
                      <span className="mono text-[11px] font-semibold uppercase tracking-[0.12em]">Trip pass</span>
                    </div>
                    <span className="mono text-[11px] text-muted">GOI · 5 friends · 3 days</span>
                  </div>
                  <div className="flex items-end justify-between gap-4 px-5 pb-4 pt-4">
                    <div>
                      <p className="eyebrow">Destination</p>
                      <p className="mt-1 font-display text-3xl font-semibold leading-none">Goa</p>
                      <p className="mt-1.5 flex items-center gap-1 text-[13px] text-muted">
                        <MapPin className="h-3.5 w-3.5" aria-hidden /> Beach, sun and questionable financial decisions.
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="eyebrow">Budget</p>
                      <p className="num mt-1 font-display text-xl font-semibold">₹50,000</p>
                      <p className="mono text-[11px] text-muted">70% used</p>
                    </div>
                  </div>

                  {/* Receipt strip */}
                  <div className="border-t border-dashed border-line bg-surface px-5 py-4">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="mono text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Recent bills</p>
                      <ReceiptText className="h-3.5 w-3.5 text-muted" aria-hidden />
                    </div>
                    <ul className="space-y-1.5">
                      {GOA_RECEIPT.map((e) => (
                        <li key={e.title} className="flex items-baseline gap-2 text-[13px]">
                          <span className="truncate font-medium">{e.title}</span>
                          <span className="min-w-4 flex-1 border-b border-dotted border-line" aria-hidden />
                          <span className="mono tabular-nums">{formatMoney(e.amountMinor)}</span>
                          <span className="sr-only">Paid by {e.paidBy}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex items-baseline justify-between border-t border-line pt-2.5">
                      <span className="text-[13px] font-medium text-muted">8 bills in total</span>
                      <span className="num font-display text-lg font-semibold">{formatMoney(GOA_TOTAL)}</span>
                    </div>
                  </div>

                  {/* Settlement result, changes with the stage control */}
                  <div className="border-t border-dashed border-line px-5 py-4" aria-live="polite">
                    <AnimatePresence mode="wait" initial={false}>
                      {stage === "bill" && (
                        <motion.div
                          key="bill"
                          initial={reduced ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={reduced ? undefined : { opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                        >
                          <p className="eyebrow">Step 1 · The mess</p>
                          <p className="mt-1.5 text-sm leading-relaxed">
                            Five friends paid for different things. Nobody remember who paid for the cab.
                          </p>
                        </motion.div>
                      )}
                      {stage === "plan" && (
                        <motion.div
                          key="plan"
                          initial={reduced ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={reduced ? undefined : { opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                        >
                          <p className="eyebrow">Step 2 · Settle up</p>
                          <p className="mt-1 font-display text-lg font-semibold">4 payments settle five people.</p>
                          <ul className="mt-2.5 space-y-1.5">
                            {GOA_PLAN.map((p, i) => (
                              <motion.li
                                key={p.from}
                                initial={reduced ? false : { opacity: 0, x: -6 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: reduced ? 0 : i * 0.05, duration: 0.16 }}
                                className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-1.5 text-[13px]"
                              >
                                <span className="font-medium">{p.from}</span>
                                <ArrowRight className="h-3 w-3 text-muted" aria-hidden />
                                <span className="font-medium">{p.to}</span>
                                <span className="num ml-auto font-semibold">{formatMoney(p.amountMinor)}</span>
                              </motion.li>
                            ))}
                          </ul>
                        </motion.div>
                      )}
                      {stage === "square" && (
                        <motion.div
                          key="square"
                          initial={reduced ? false : { opacity: 0, scale: 0.97 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={reduced ? undefined : { opacity: 0, scale: 0.97 }}
                          transition={{ duration: 0.2 }}
                          className="flex items-center gap-3"
                        >
                          <span className="stamp-in grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-brand-forest text-brand-forest">
                            <Check className="h-5 w-5" aria-hidden />
                          </span>
                          <div>
                            <p className="font-display text-lg font-semibold leading-tight">Everyone&apos;s square.</p>
                            <p className="text-[13px] text-muted">Confirmed balances are zero for all five friends.</p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Stage control */}
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-2 p-1.5" role="group" aria-label="Preview steps">
                  {([
                    ["bill", "1 · Bills"],
                    ["plan", "2 · Plan"],
                    ["square", "3 · Square"],
                  ] as [Stage, string][]).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setStage(id)}
                      aria-pressed={stage === id}
                      className={`h-9 flex-1 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                        stage === id ? "bg-brand-forest text-paper" : "text-muted hover:bg-surface-3 hover:text-fg"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- The problem ---------------- */}
        <section className="border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <p className="eyebrow">The group chat problem</p>
              <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                The group chat is not an accountant.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
                Somebody paid. Somebody forgot. Somebody&apos;s cousin covered the cab. After a week, the spreadsheet is stale and nobody wants to ask again.
              </p>
              <p className="mt-5 max-w-md border-l-2 border-brand-forest pl-4 text-[15px] leading-relaxed">
                Contri logs each bill with who paid and who shared it. The server does the math. Everyone sees the same clear answer.
              </p>
            </div>
            <div className="rounded-2xl border border-line bg-surface-2 p-5 sm:p-6" aria-label="Illustration of a typical group chat">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <p className="text-sm font-semibold">Goa squad</p>
                <span className="mono text-[11px] text-muted">5 members · illustration</span>
              </div>
              <ul className="mt-4 space-y-3.5 text-[13px]">
                {[
                  ["Rahul", "Bro, how much do I owe you?"],
                  ["Aryan", "Wait, who paid for the petrol?"],
                  ["Priya", "Didn't I already pay?"],
                  ["Ananya", "Someone make a sheet please."],
                ].map(([name, text]) => (
                  <li key={name} className="flex gap-3">
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-3 text-[10px] font-semibold text-fg/70" aria-hidden>
                      {name.slice(0, 1)}
                    </span>
                    <div>
                      <p className="text-[11px] font-semibold text-muted">{name}</p>
                      <p className="mt-0.5 rounded-xl rounded-tl-sm bg-surface-3 px-3 py-2 leading-snug">{text}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-5 border-t border-line pt-3 text-[13px] text-muted">
                Contri replaces this whole thread with one shared ledger.
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- Quick Contri ---------------- */}
        <section id="quick-contri" className="scroll-mt-16 border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="eyebrow">Quick Contri</p>
              <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                Type it like you&apos;d text it.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
                Write the expense in plain English or Hinglish. Contri pulls out the amount, the category, who paid and who shared it. You check the preview and fix anything before it saves. Nothing is saved until you confirm.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {QUICK_EXAMPLES.map((ex, i) => (
                  <button
                    key={ex.phrase}
                    type="button"
                    onClick={() => setExample(i)}
                    aria-pressed={example === i}
                    className={`max-w-full rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${
                      example === i
                        ? "border-brand-forest bg-brand-forest text-paper"
                        : "border-line bg-surface-2 text-fg/80 hover:bg-surface-3"
                    }`}
                  >
                    <span className="line-clamp-1">“{ex.phrase}”</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface-2 p-5 sm:p-6">
              <label className="eyebrow" htmlFor="quick-demo">What you type</label>
              <div id="quick-demo" className="mt-2 rounded-xl border border-line bg-surface px-4 py-3 font-display text-lg leading-snug">
                {QUICK_EXAMPLES[example].phrase}
              </div>
              <div className="route-line my-5 text-brand-forest/50" aria-hidden />
              <p className="eyebrow">What Contri reads</p>
              <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line">
                {[
                  ["Amount", QUICK_EXAMPLES[example].amount],
                  ["Category", QUICK_EXAMPLES[example].category],
                  ["Paid by", QUICK_EXAMPLES[example].payer],
                  ["Split between", QUICK_EXAMPLES[example].between],
                ].map(([k, v]) => (
                  <div key={k} className="bg-surface-2 px-3.5 py-3">
                    <dt className="text-[11px] font-medium text-muted">{k}</dt>
                    <dd className="mt-0.5 text-sm font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 flex items-start gap-2 text-[13px] leading-snug text-muted">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-forest" aria-hidden />
                The result opens as an editable expense. No automatic saving.
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- How it works ---------------- */}
        <section id="how-it-works" className="scroll-mt-16 border-b border-line">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <p className="eyebrow">Adding expenses</p>
                <h2 className="mt-3 max-w-xl font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                  However the bill landed, there&apos;s a way to log it.
                </h2>
              </div>
              <p className="max-w-xs text-[15px] leading-relaxed text-muted">
                Start with the amount. Add the people. Choose how to share it. A live server preview shows each share before you save.
              </p>
            </div>

            <ol className="mt-10 divide-y divide-line border-y border-line">
              {SPLIT_METHODS.map(([name, text], i) => (
                <li key={name} className="grid gap-2 py-4 sm:grid-cols-[64px_180px_1fr] sm:items-baseline sm:gap-6">
                  <span className="mono text-xs text-muted">{String(i + 1).padStart(2, "0")}</span>
                  <span className="font-display text-lg font-semibold">{name}</span>
                  <span className="text-sm leading-relaxed text-muted">{text}</span>
                </li>
              ))}
            </ol>

            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              {[
                { icon: Users, title: "Multiple payers", text: "Two friends split the hotel bill? Add both as payers with exact amounts." },
                { icon: Split, title: "Private or shared", text: "Keep a personal buy private to you, or share it with everyone on the trip." },
                { icon: ReceiptText, title: "Checked on the server", text: "Shares always add up to the bill, to the paisa. The client only shows the result." },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-line bg-surface-2 p-4">
                  <item.icon className="h-4 w-4 text-brand-forest" aria-hidden />
                  <h3 className="mt-3 text-sm font-semibold">{item.title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---------------- Settle up ---------------- */}
        <section id="settle" className="scroll-mt-16 border-b border-line bg-surface-2">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div>
              <p className="eyebrow">Balances & settling</p>
              <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                Who pays whom. In plain sight.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
                Each person has one net number: paid minus share, plus confirmed payments. Contri turns that into a short list of transfers. No graph to decode.
              </p>
              <ul className="mt-6 space-y-3 text-sm">
                {[
                  "Owed money and money to receive each have a word, a sign and a colour.",
                  "A pending payment stays separate until the receiver confirms it.",
                  "Already paid outside Contri? Record it and let the receiver confirm or reject.",
                  "When every confirmed balance is zero, the group is settled.",
                ].map((line) => (
                  <li key={line} className="flex gap-2.5 leading-relaxed">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-green" aria-hidden />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 max-w-md text-[13px] leading-relaxed text-muted">
                For up to 10 members with a balance, an exact search finds the fewest payments. Larger groups use a greedy method — quick and practical, but not always the mathematical minimum.
              </p>
            </div>

            <div className="ticket p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Goa Gone Wild</p>
                  <p className="mt-1 font-display text-xl font-semibold">Settle up plan</p>
                </div>
                <span className="stamp border-brand-forest/60 text-brand-forest">4 payments</span>
              </div>
              <ul className="mt-4 divide-y divide-line">
                {GOA_PLAN.map((p) => (
                  <li key={p.from} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        <span>{p.from}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden />
                        <span>pays {p.to}</span>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">
                        <ArrowUpRight className="h-3 w-3" aria-hidden /> {p.from} sends, {p.to} receives
                      </p>
                    </div>
                    <span className="num font-display text-lg font-semibold">{formatMoney(p.amountMinor)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between border-t border-dashed border-line pt-3.5">
                <span className="text-[13px] text-muted">Aryan receives in total</span>
                <span className="num font-display text-xl font-semibold text-brand-green">+{formatMoney(1_300_000)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- Analytics & budget ---------------- */}
        <section className="border-b border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-2 lg:items-center">
            <div className="order-2 lg:order-1">
              <div className="rounded-2xl border border-line bg-surface-2 p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="eyebrow">Where the money went</p>
                    <p className="mt-1 font-display text-xl font-semibold">Goa · {formatMoney(GOA_TOTAL)}</p>
                  </div>
                  <span className="mono text-[11px] text-muted">8 bills</span>
                </div>
                <ul className="mt-5 space-y-3">
                  {GOA_CATEGORIES.map((c) => {
                    const pct = Math.round((c.amountMinor / GOA_TOTAL) * 100);
                    return (
                      <li key={c.label} className="grid grid-cols-[104px_1fr_auto] items-center gap-3 text-[13px] sm:grid-cols-[120px_1fr_auto]">
                        <span className="truncate text-fg/80">{c.label}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
                          <span className="block h-full rounded-full bg-brand-forest" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="num w-20 text-right font-medium tabular-nums">{formatMoney(c.amountMinor)}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-5 border-t border-line pt-4">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-muted">Trip budget</span>
                    <span className="num font-medium">₹15,000 left of ₹50,000</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="img" aria-label="70 percent of the Goa trip budget is used">
                    <div className="h-full w-[70%] rounded-full bg-brand-lime" />
                  </div>
                  <p className="mt-2 text-[13px] text-muted">Friendly alerts arrive at 50, 75, 90 and 100 percent of the budget.</p>
                </div>
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <p className="eyebrow">Analytics</p>
              <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                Answers, not a wall of charts.
              </h2>
              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
                Where did the money go? Who paid the most? What did I actually spend? How much budget is left? Contri answers these with direct labels and plain sentences, using only your trip&apos;s real numbers.
              </p>
              <p className="mt-4 max-w-md text-[13px] leading-relaxed text-muted">
                Your share is shown separately from the group average, because different bills have different people on them.
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- Wrapped ---------------- */}
        <section className="border-b border-line">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
              <div>
                <p className="eyebrow">Trip Wrapped</p>
                <h2 className="mt-3 max-w-md font-display text-3xl font-semibold leading-[1.08] sm:text-[2.5rem]">
                  One last thing before the memories take over.
                </h2>
                <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted">
                  After the trip, Contri turns the ledger into a shareable recap: the total damage, the biggest splurge, who paid the most, and a squad award for everyone. It prints clean too.
                </p>
                <p className="mt-4 max-w-md text-[13px] leading-relaxed text-muted">
                  Games and streaks live in their own Fun Zone. Points never touch real balances, and achievements come from real activity only.
                </p>
              </div>

              <div className="relative mx-auto w-full max-w-sm">
                <div aria-hidden className="absolute inset-0 translate-x-3 translate-y-3 rotate-2 rounded-2xl border border-line bg-surface-3" />
                <div className="relative overflow-hidden rounded-2xl border border-line bg-brand-forest p-6 text-paper shadow-pop sm:p-7">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-paper/70">
                    <span className="mono">Contri Wrapped</span>
                    <span className="mono">Goa · 2026</span>
                  </div>
                  <p className="mt-7 font-display text-[2.6rem] font-semibold leading-none tracking-tight">₹35,000</p>
                  <p className="mt-2 text-sm text-paper/80">spent by five friends across eight bills.</p>
                  <div className="mt-7 grid grid-cols-2 gap-4 border-t border-paper/20 pt-5">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.1em] text-paper/60">Top category</p>
                      <p className="mt-1 font-display text-lg font-semibold">Stay</p>
                      <p className="num text-[13px] text-paper/75">₹15,000</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.1em] text-paper/60">Biggest payer</p>
                      <p className="mt-1 font-display text-lg font-semibold">Aryan</p>
                      <p className="num text-[13px] text-paper/75">₹20,000 paid</p>
                    </div>
                  </div>
                  <div className="mt-6 flex items-center gap-2.5 border-t border-dashed border-paper/25 pt-4">
                    <span className="grid h-8 w-8 place-items-center rounded-md bg-brand-lime text-ink">
                      <Ticket className="h-4 w-4" aria-hidden />
                    </span>
                    <p className="mono text-[11px] uppercase tracking-[0.1em] text-paper/70">Squad award: The Sponsor</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- FAQ ---------------- */}
        <section id="faq" className="scroll-mt-16 border-b border-line">
          <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 sm:py-20">
            <p className="eyebrow">Good questions</p>
            <h2 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">Everything you might ask.</h2>
            <div className="mt-8 divide-y divide-line border-y border-line">
              {FAQS.map((f) => (
                <details key={f.q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium">
                    {f.q}
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" aria-hidden />
                  </summary>
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------------- Final CTA ---------------- */}
        <section className="border-b border-line bg-surface-2">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="eyebrow">Start free</p>
              <h2 className="mt-3 max-w-xl font-display text-3xl font-semibold leading-[1.06] sm:text-[2.75rem]">
                Enjoy the trip. We&apos;ll handle the awkward money part.
              </h2>
              <p className="mt-3 max-w-lg text-[15px] text-muted">
                Make a trip, add your people, log the first bill. Or look around the demo first — it takes one tap.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row lg:flex-col">
              <Link href="/signup">
                <Button size="lg" className="w-full">
                  Start a trip <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </Link>
              <Button size="lg" variant="outline" className="w-full" onClick={tryDemo} loading={demoLoading}>
                Try a demo
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* ---------------- Footer ---------------- */}
      <footer className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link href="/" className="flex items-center gap-2.5" aria-label="Contri home">
              <LogoMark />
              <span className="font-display text-lg font-semibold">Contri</span>
            </Link>
            <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-muted">
              Good trips. Bad decisions. Clear accounts. Contri tracks who owes whom. It never holds or moves your money.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted" aria-label="Footer">
            <a href="#how-it-works" className="hover:text-fg">How it works</a>
            <a href="#quick-contri" className="hover:text-fg">Quick Contri</a>
            <a href="#settle" className="hover:text-fg">Settle up</a>
            <a href="#faq" className="hover:text-fg">FAQ</a>
            <Link href="/login" className="hover:text-fg">Sign in</Link>
            <Link href="/signup" className="hover:text-fg">Start a trip</Link>
          </nav>
        </div>
        <p className="mt-8 border-t border-line pt-5 text-[12px] text-muted">Made for friends who split bills and adventures.</p>
      </footer>
    </div>
  );
}

import { BrandMark } from "@/components/ui/BrandMark";

function LogoMark() {
  return <BrandMark size="md" />;
}
