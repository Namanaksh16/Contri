"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Dices, RotateCcw, Trophy } from "lucide-react";
import { Avatar, Badge, Button, Card, EmptyState, Input, Label, Segmented, Select } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { apiPost, errorMessage } from "@/lib/client/api";
import { formatMoney, parseAmountToMinor } from "@/lib/calculations/money";
import type { TripDetail } from "@/types/api";
import type { TripMemberRecord } from "@/types";

type GameId = "spin" | "guess" | "likely" | "trivia" | "rps" | "decision" | "bingo" | "emoji";

const GAMES: { id: GameId; title: string; emoji: string; subtitle: string }[] = [
  { id: "spin", title: "Spin the Squad", emoji: "🎡", subtitle: "Who chooses today's restaurant?" },
  { id: "guess", title: "Guess the Bill", emoji: "💰", subtitle: "Closest guess to the actual bill wins." },
  { id: "likely", title: "Who's Most Likely To?", emoji: "👀", subtitle: "Vote. Reveal. Roast gently." },
  { id: "trivia", title: "Trip Trivia", emoji: "🧠", subtitle: "Questions generated from your real trip." },
  { id: "rps", title: "Rock Paper Scissors", emoji: "✊", subtitle: "Best of 3 or best of 5." },
  { id: "decision", title: "The Decision Maker", emoji: "🎲", subtitle: "For the indecisive squad." },
  { id: "bingo", title: "Trip Bingo", emoji: "🎯", subtitle: "5×5 board of trip activities." },
  { id: "emoji", title: "Emoji Destination", emoji: "🌍", subtitle: "Guess the place from emoji clues." },
];

const WIN_COLORS = ["#164B36", "#D4F568", "#A4552F", "#2A6478", "#B08A3E"];

function burst() {
  confetti({ particleCount: 90, spread: 75, origin: { y: 0.65 }, colors: WIN_COLORS });
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface GameProps {
  detail: TripDetail;
  onWin: (memberId: string, detailText: string) => Promise<void>;
}

export function GamesTab({ detail, onChanged }: { detail: TripDetail; onChanged: () => void }) {
  const { toast } = useToast();
  const [game, setGame] = useState<GameId | null>(null);
  const activeMembers = useMemo(() => detail.members.filter((m) => m.status === "active"), [detail.members]);
  const nameOf = (id: string) => activeMembers.find((m) => m.id === id)?.displayName ?? "Unknown";

  async function record(gameType: GameId, title: string, winnerMemberId: string, detailText: string) {
    try {
      await apiPost(`/api/trips/${detail.trip.id}/games`, { gameType, title, winnerMemberId, detail: detailText });
      onChanged();
      burst();
      toast(`${nameOf(winnerMemberId)} wins ${title}! Game points never touch real balances.`);
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  if (!detail.trip.settings.gamesEnabled) {
    return <EmptyState emoji="🎮" title="Games are switched off for this trip" hint="The trip owner can turn games on in trip settings." />;
  }

  const current = GAMES.find((g) => g.id === game);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-3xl font-black">Fun Zone 🎮</h2>
        <p className="mt-1 text-sm text-muted">Because splitting bills shouldn&apos;t be the only thing we do together.</p>
        <p className="mt-2 rounded-xl bg-surface-3/60 px-3 py-2 text-xs text-muted">
          All games are optional. Game results award XP only. They never create money obligations or change real balances.
        </p>
      </div>

      {game && current ? (
        <>
          <div className="flex items-center gap-3">
            <Button variant="soft" size="sm" onClick={() => setGame(null)}><ArrowLeft className="h-4 w-4" /> All games</Button>
            <h3 className="font-display text-xl font-bold">{current.emoji} {current.title}</h3>
          </div>
          {game === "spin" && <SpinSquad detail={detail} onWin={(id, d) => record("spin", "Spin the Squad", id, d)} />}
          {game === "guess" && <GuessBill detail={detail} onWin={(id, d) => record("guess", "Guess the Bill", id, d)} />}
          {game === "likely" && <MostLikely detail={detail} onWin={(id, d) => record("likely", "Who's Most Likely To", id, d)} />}
          {game === "trivia" && <TripTrivia detail={detail} onWin={(id, d) => record("trivia", "Trip Trivia", id, d)} />}
          {game === "rps" && <RockPaperScissors detail={detail} onWin={(id, d) => record("rps", "Rock Paper Scissors", id, d)} />}
          {game === "decision" && <DecisionMaker />}
          {game === "bingo" && <TripBingo detail={detail} onWin={(id, d) => record("bingo", "Trip Bingo", id, d)} />}
          {game === "emoji" && <EmojiDestination detail={detail} onWin={(id, d) => record("emoji", "Emoji Destination", id, d)} />}
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {GAMES.map((g) => (
              <button
                key={g.id}
                onClick={() => setGame(g.id)}
                className="group rounded-[22px] border border-line bg-surface-2 p-4 text-left shadow-soft transition hover:-translate-y-1 hover:border-brand-purple/50"
              >
                <span className="text-3xl" aria-hidden>{g.emoji}</span>
                <p className="mt-2 font-display text-base font-bold">{g.title}</p>
                <p className="mt-0.5 text-xs text-muted">{g.subtitle}</p>
                <span className="mt-3 inline-block rounded-full bg-surface-3 px-2.5 py-1 text-[10px] font-bold text-brand-lime opacity-0 transition group-hover:opacity-100">Play →</span>
              </button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-display text-lg font-bold"><Trophy className="h-4 w-4 text-brand-lime" /> Leaderboard</h3>
                <Badge tone="purple">Game points only</Badge>
              </div>
              {detail.games.length === 0 ? (
                <p className="text-sm text-muted">Every legend starts somewhere. Win a game to appear here.</p>
              ) : (
                <ul className="space-y-2">
                  {[...activeMembers]
                    .map((m) => ({ m, wins: detail.games.filter((g) => g.winnerMemberId === m.id).length }))
                    .filter((x) => x.wins > 0)
                    .sort((a, b) => b.wins - a.wins)
                    .map(({ m, wins }, i) => (
                      <li key={m.id} className="flex items-center gap-3 rounded-2xl bg-surface-3/60 px-3 py-2.5">
                        <span className="w-5 font-display font-bold text-muted">{i + 1}</span>
                        <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="sm" />
                        <span className="flex-1 truncate text-sm font-semibold">{m.displayName}</span>
                        <span className="font-display font-bold text-brand-lime">{wins} win{wins === 1 ? "" : "s"}</span>
                      </li>
                    ))}
                </ul>
              )}
            </Card>
            <Card>
              <h3 className="mb-3 font-display text-lg font-bold">Recent results</h3>
              {detail.games.length === 0 ? (
                <p className="text-sm text-muted">No games played yet.</p>
              ) : (
                <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {detail.games.slice(0, 12).map((g) => (
                    <li key={g.id} className="flex items-start gap-3 rounded-2xl bg-surface-3/60 px-3 py-2.5 text-sm">
                      <span className="text-lg" aria-hidden>{GAMES.find((x) => x.id === g.gameType)?.emoji ?? "🎮"}</span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{nameOf(g.winnerMemberId)} won {g.title}</p>
                        {g.detail && <p className="truncate text-xs text-muted">{g.detail}</p>}
                      </div>
                      <span className="text-[11px] text-muted">{new Date(g.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================== 1. Spin the Squad ============================== */
function SpinSquad({ detail, onWin }: GameProps) {
  const members = detail.members.filter((m) => m.status === "active");
  const [activity, setActivity] = useState("Who chooses today's restaurant?");
  const [selected, setSelected] = useState<string[]>(members.map((m) => m.id));
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<TripMemberRecord | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [removeWinners, setRemoveWinners] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const pool = members.filter((m) => selected.includes(m.id));
  const seg = pool.length > 0 ? 360 / pool.length : 360;
  const gradient = pool.length === 0
    ? "#22222c"
    : `conic-gradient(${pool.map((m, i) => `${m.avatarColor} ${i * seg}deg ${(i + 1) * seg}deg`).join(", ")})`;

  function spin() {
    if (spinning || pool.length === 0) return;
    setWinner(null);
    setSpinning(true);
    const idx = Math.floor(Math.random() * pool.length);
    const targetCenter = idx * seg + seg / 2 + (Math.random() * 0.5 - 0.25) * seg;
    const turns = 5 + Math.floor(Math.random() * 3);
    const next = angle + turns * 360 + ((360 - (angle % 360) + (360 - targetCenter) + 360) % 360);
    setAngle(next);
    timer.current = setTimeout(async () => {
      const w = pool[idx];
      setSpinning(false);
      setWinner(w);
      setHistory((h) => [`${w.displayName} — ${activity}`, ...h].slice(0, 8));
      if (removeWinners) setSelected((s) => s.filter((id) => id !== w.id));
      await onWin(w.id, activity);
    }, 3900);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="flex flex-col items-center gap-4">
        <div>
          <Label htmlFor="spin-activity">Activity title</Label>
          <Input id="spin-activity" value={activity} onChange={(e) => setActivity(e.target.value)} maxLength={80} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["Who chooses today's restaurant?", "Who gets the window seat?", "Who controls the music?", "Who takes the group photo?", "Who plans tomorrow's itinerary?"].map((a) => (
              <button key={a} type="button" onClick={() => setActivity(a)} className="rounded-full bg-surface-3 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg">{a}</button>
            ))}
          </div>
        </div>
        <div className="relative h-64 w-64 sm:h-72 sm:w-72">
          <div aria-hidden className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 text-2xl">🔻</div>
          <div
            className="h-full w-full rounded-full border-[6px] border-surface-3 shadow-soft"
            style={{ background: gradient, transform: `rotate(${angle}deg)`, transition: "transform 3.8s cubic-bezier(0.12, 0.8, 0.08, 1)" }}
            role="img"
            aria-label={`Prize wheel with ${pool.length} members`}
          >
            {pool.map((m, i) => {
              const mid = i * seg + seg / 2;
              const rad = ((mid - 90) * Math.PI) / 180;
              return (
                <span key={m.id} aria-hidden className="absolute left-1/2 top-1/2 text-lg" style={{ transform: `translate(-50%,-50%) translate(${Math.cos(rad) * 96}px, ${Math.sin(rad) * 96}px)` }}>
                  {m.emoji}
                </span>
              );
            })}
          </div>
          <button onClick={spin} disabled={spinning || pool.length === 0} className="absolute inset-0 m-auto h-16 w-16 rounded-full bg-surface text-xs font-black text-fg shadow-soft ring-4 ring-brand-lime transition active:scale-90 disabled:opacity-60">
            {spinning ? "…" : "SPIN"}
          </button>
        </div>
        {winner ? (
          <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">The chosen one is…</p>
            <p className="mt-1 font-display text-3xl font-black text-brand-lime">{winner.displayName}! 🎉</p>
            <p className="mt-1 text-sm text-muted">{activity}</p>
          </motion.div>
        ) : (
          <p className="text-sm text-muted">{pool.length} member{pool.length === 1 ? "" : "s"} on the wheel. Tap SPIN.</p>
        )}
      </Card>
      <div className="space-y-4">
        <Card>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Participants ({pool.length})</p>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const on = selected.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelected((s) => (on ? s.filter((x) => x !== m.id) : [...s, m.id]))}
                  aria-pressed={on}
                  className={`flex items-center gap-2 rounded-2xl border px-3 py-1.5 text-xs font-semibold transition ${on ? "border-brand-lime bg-brand-lime/10" : "border-line bg-surface-3/40 text-muted"}`}
                >
                  <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                  {m.displayName}
                </button>
              );
            })}
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={removeWinners} onChange={(e) => setRemoveWinners(e.target.checked)} className="h-4 w-4 accent-[var(--brand-forest)]" />
            Remove the winner before the next spin
          </label>
        </Card>
        <Card>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Spin history</p>
          {history.length === 0 ? <p className="text-sm text-muted">No spins yet.</p> : (
            <ol className="space-y-1.5 text-sm">
              {history.map((h, i) => <li key={i} className="rounded-xl bg-surface-3/60 px-3 py-2">{h}</li>)}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ============================== 2. Guess the Bill ============================== */
function GuessBill({ detail, onWin }: GameProps) {
  const members = detail.members.filter((m) => m.status === "active");
  const currency = detail.trip.baseCurrency;
  const [actual, setActual] = useState("");
  const [guesses, setGuesses] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<{ winner: TripMemberRecord; actualMinor: number; rows: { m: TripMemberRecord; guessMinor: number; diff: number }[] } | null>(null);
  const [rounds, setRounds] = useState<{ winner: string; actualMinor: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  function reveal() {
    setError(null);
    let actualMinor: number;
    try {
      actualMinor = parseAmountToMinor(actual);
    } catch {
      setError("Enter the actual bill amount first.");
      return;
    }
    if (actualMinor <= 0) {
      setError("The actual bill must be more than zero.");
      return;
    }
    const rows = members
      .filter((m) => (guesses[m.id] ?? "").trim() !== "")
      .map((m) => {
        let g = 0;
        try { g = parseAmountToMinor(guesses[m.id]); } catch { g = 0; }
        return { m, guessMinor: g, diff: Math.abs(g - actualMinor) };
      });
    if (rows.length === 0) {
      setError("Add at least one guess.");
      return;
    }
    rows.sort((a, b) => a.diff - b.diff);
    setRevealed({ winner: rows[0].m, actualMinor, rows });
    setRounds((r) => [{ winner: rows[0].m.displayName, actualMinor }, ...r].slice(0, 6));
    void onWin(rows[0].m.id, rows[0].diff === 0 ? "Exact guess!" : `Only ${formatMoney(rows[0].diff, currency)} away!`);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <p className="mb-1 font-display text-lg font-bold">Host setup</p>
        <p className="mb-3 text-xs text-muted">Keep the bill amount secret until everyone has guessed. Guesses can be typed privately, one device at a time.</p>
        <Label htmlFor="actual-bill">Actual bill ({currency})</Label>
        <Input id="actual-bill" type="password" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value.replace(/[^\d.]/g, ""))} placeholder="Secret amount" autoComplete="off" />
        <div className="mt-4 space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3">
              <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
              <span className="flex-1 truncate text-sm">{m.displayName}&apos;s guess</span>
              <Input
                value={guesses[m.id] ?? ""}
                onChange={(e) => setGuesses((g) => ({ ...g, [m.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                inputMode="decimal"
                placeholder="0"
                className="w-32 py-2 text-right tabular-nums"
                aria-label={`${m.displayName}'s guess`}
                type="password"
              />
            </div>
          ))}
        </div>
        {error && <p className="mt-3 text-sm text-brand-coral">{error}</p>}
        <div className="mt-4 flex gap-2">
          <Button onClick={reveal} className="flex-1">Reveal the bill</Button>
          <Button
            variant="soft"
            onClick={() => { setRevealed(null); setActual(""); setGuesses({}); }}
            aria-label="New round"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </Card>
      <Card>
        <p className="mb-3 font-display text-lg font-bold">Results</p>
        {!revealed ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">Lock the guesses, then reveal the actual bill.</p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-brand-lime/10 p-4 text-center">
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Actual Bill</p>
              <p className="font-display text-4xl font-black tabular-nums">{formatMoney(revealed.actualMinor, currency)}</p>
              <p className="mt-2 font-display text-lg font-bold text-brand-lime">Winner: {revealed.winner.displayName} — {revealed.rows[0].diff === 0 ? "Exact!" : `only ${formatMoney(revealed.rows[0].diff, currency)} away!`}</p>
            </div>
            <ul className="space-y-2">
              {revealed.rows.map((r, i) => (
                <li key={r.m.id} className="flex items-center gap-3 rounded-2xl bg-surface-3/60 px-3 py-2.5 text-sm">
                  <span className="w-5 font-display font-bold text-muted">{i + 1}</span>
                  <Avatar name={r.m.displayName} color={r.m.avatarColor} emoji={r.m.emoji} size="xs" />
                  <span className="flex-1 truncate font-semibold">{r.m.displayName}</span>
                  <span className="tabular-nums text-muted">{formatMoney(r.guessMinor, currency)}</span>
                  <span className="w-24 text-right text-xs font-semibold tabular-nums">± {formatMoney(r.diff, currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {rounds.length > 0 && (
          <div className="mt-4 border-t border-line pt-3">
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Final leaderboard</p>
            <p className="text-sm text-muted">{rounds.map((r) => `${r.winner} (${formatMoney(r.actualMinor, currency)})`).join(" · ")}</p>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ============================== 3. Who's Most Likely To? ============================== */
const LIKELY_QUESTIONS = [
  "Who is most likely to miss a flight?",
  "Who takes 100 photos of the same sunset?",
  "Who is most likely to forget their charger?",
  "Who takes the longest to get ready?",
  "Who is most likely to sleep through an alarm?",
  "Who would survive without Google Maps?",
  "Who is the unofficial group photographer?",
  "Who packs their entire house for a weekend trip?",
  "Who is most likely to plan the next trip?",
];

function MostLikely({ detail, onWin }: GameProps) {
  const members = detail.members.filter((m) => m.status === "active");
  const [question, setQuestion] = useState(LIKELY_QUESTIONS[0]);
  const [custom, setCustom] = useState("");
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [revealed, setRevealed] = useState(false);
  const total = Object.values(votes).reduce((s, v) => s + v, 0);
  const [recorded, setRecorded] = useState(false);

  function reset() {
    setVotes({});
    setRevealed(false);
    setRecorded(false);
  }

  const ranked = [...members].map((m) => ({ m, votes: votes[m.id] ?? 0 })).sort((a, b) => b.votes - a.votes);

  async function reveal() {
    if (total === 0) return;
    setRevealed(true);
    if (!recorded && ranked[0] && ranked[0].votes > 0) {
      setRecorded(true);
      await onWin(ranked[0].m.id, `${ranked[0].votes} of ${total} votes · "${question}"`);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <Label htmlFor="likely-q">Question</Label>
        <Select id="likely-q" value={question} onChange={(e) => { setQuestion(e.target.value); reset(); }}>
          {LIKELY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
        </Select>
        <div className="mt-3">
          <Label htmlFor="likely-custom">Or write a custom question</Label>
          <div className="flex gap-2">
            <Input id="likely-custom" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Who is most likely to…" maxLength={100} />
            <Button variant="soft" onClick={() => { if (custom.trim()) { setQuestion(custom.trim()); setCustom(""); reset(); } }}>Use</Button>
          </div>
        </div>
        <p className="mt-4 font-display text-lg font-bold">{question}</p>
        <p className="mt-1 text-xs text-muted">Tap a member to add a vote. Votes stay anonymous in the results.</p>
        <div className="mt-4 space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl bg-surface-3/50 px-3 py-2">
              <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="sm" />
              <span className="flex-1 truncate text-sm font-semibold">{m.displayName}</span>
              <span className="w-7 text-center font-display font-bold">{votes[m.id] ?? 0}</span>
              <Button size="sm" variant="soft" onClick={() => setVotes((v) => ({ ...v, [m.id]: (v[m.id] ?? 0) + 1 }))} aria-label={`Add vote for ${m.displayName}`}>+ Vote</Button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <Button className="flex-1" onClick={reveal} disabled={total === 0 || revealed}>Reveal results ({total} vote{total === 1 ? "" : "s"})</Button>
          <Button variant="soft" onClick={reset} aria-label="Reset votes"><RotateCcw className="h-4 w-4" /></Button>
        </div>
      </Card>
      <Card>
        <p className="mb-3 font-display text-lg font-bold">Results</p>
        {!revealed ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">Vote first. Results reveal together, so nobody gets embarrassed early.</p>
        ) : (
          <div className="space-y-3">
            {ranked.map(({ m, votes: v }) => {
              const pct = total > 0 ? Math.round((v / total) * 100) : 0;
              return (
                <div key={m.id}>
                  <div className="mb-1 flex items-center gap-2 text-sm">
                    <Avatar name={m.displayName} color={m.avatarColor} emoji={m.emoji} size="xs" />
                    <span className="flex-1 truncate font-semibold">{m.displayName}</span>
                    <span className="tabular-nums font-bold">{pct}%</span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-fg/10">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6 }} className="h-full rounded-full" style={{ background: m.avatarColor }} />
                  </div>
                </div>
              );
            })}
            <p className="pt-1 font-display text-lg font-bold text-brand-lime">Verdict: {ranked[0]?.m.displayName} 👀</p>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ============================== 4. Trip Trivia ============================== */
interface TriviaQ { q: string; options: string[]; answer: string; }

function buildTrivia(detail: TripDetail, currency: string): TriviaQ[] {
  const expenses = detail.expenses.filter((e) => !e.isPrivate);
  if (expenses.length < 2) return [];
  const fmt = (m: number) => formatMoney(m, currency);
  const qs: TriviaQ[] = [];
  const rand = Math.random;

  const first = [...expenses].sort((a, b) => a.date.localeCompare(b.date))[0];
  const titles = shuffle([...new Set(expenses.map((e) => e.title))]).slice(0, 4);
  if (titles.includes(first.title) && titles.length >= 2) {
    qs.push({ q: "What was our first recorded expense?", options: shuffle(titles), answer: first.title });
  }

  const catMap = new Map<string, number>();
  for (const e of expenses) catMap.set(e.categoryName, (catMap.get(e.categoryName) ?? 0) + e.amountMinor);
  const topCat = [...catMap.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topCat) {
    const others = shuffle([...catMap.keys()].filter((c) => c !== topCat[0])).slice(0, 3);
    if (others.length >= 1) qs.push({ q: "Which category had the highest spending?", options: shuffle([topCat[0], ...others]), answer: topCat[0] });
  }

  const count = expenses.length;
  const countOptions = [...new Set([count, count + 1, Math.max(count - 1, 1), count + 2, count + 3])].slice(0, 4).map(String);
  qs.push({ q: "How many shared expenses did we record?", options: shuffle(countOptions), answer: String(count) });

  const dayMap = new Map<string, number>();
  for (const e of expenses) dayMap.set(e.date.slice(0, 10), (dayMap.get(e.date.slice(0, 10)) ?? 0) + e.amountMinor);
  const topDay = [...dayMap.entries()].sort((a, b) => b[1] - a[1])[0];
  if (topDay && dayMap.size >= 2) {
    const others = shuffle([...dayMap.keys()].filter((d) => d !== topDay[0])).slice(0, 3);
    const label = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
    qs.push({ q: "Which day had the most spending?", options: shuffle([label(topDay[0]), ...others.map(label)]), answer: label(topDay[0]) });
  }

  const biggest = expenses.reduce((a, b) => (b.amountMinor > a.amountMinor ? b : a));
  const bigOthers = shuffle(expenses.filter((e) => e.id !== biggest.id).map((e) => `${e.categoryEmoji} ${e.title}`)).slice(0, 3);
  if (bigOthers.length >= 1) {
    qs.push({ q: "Which was our most expensive single expense?", options: shuffle([`${biggest.categoryEmoji} ${biggest.title}`, ...bigOthers]), answer: `${biggest.categoryEmoji} ${biggest.title}` });
  }
  const total = expenses.reduce((s, e) => s + e.amountMinor, 0);
  if (rand() >= 0) {
    const opts = [...new Set([total, total + 100000, Math.max(total - 50000, 100), total + 250000])].slice(0, 4).map(fmt);
    qs.push({ q: "How much did our squad spend in total?", options: shuffle(opts), answer: fmt(total) });
  }
  return shuffle(qs).slice(0, 5);
}

function TripTrivia({ detail, onWin }: GameProps) {
  const currency = detail.trip.baseCurrency;
  const questions = useMemo(() => buildTrivia(detail, currency), [detail, currency]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [timeLeft, setTimeLeft] = useState(15);
  const recorded = useRef(false);

  const q = questions[index];

  useEffect(() => {
    if (!q || picked !== null || done) return;
    if (timeLeft <= 0) {
      setPicked("__timeout__");
      return;
    }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [q, picked, done, timeLeft]);

  if (questions.length === 0) {
    return <EmptyState emoji="🧠" title="Not enough trip data yet" hint="Add at least two shared expenses and Contri will build trivia questions from your real trip." />;
  }

  async function pick(option: string) {
    if (picked !== null || !q) return;
    setPicked(option);
    if (option === q.answer) setScore((s) => s + 1);
  }

  async function next() {
    if (index + 1 >= questions.length) {
      setDone(true);
      const finalScore = score;
      if (!recorded.current && finalScore > 0) {
        recorded.current = true;
        await onWin(detail.currentMemberId, `${finalScore} of ${questions.length} correct answers`);
      }
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
    setTimeLeft(15);
  }

  function restart() {
    setIndex(0);
    setPicked(null);
    setScore(0);
    setDone(false);
    setTimeLeft(15);
    recorded.current = false;
  }

  if (done) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <span className="text-5xl" aria-hidden>{score >= Math.ceil(questions.length / 2) ? "🏆" : "🧠"}</span>
        <h3 className="mt-3 font-display text-2xl font-bold">You scored {score} / {questions.length}</h3>
        <p className="mt-1 text-sm text-muted">{score === questions.length ? "Certified Trip Historian." : score > 0 ? "Solid memory. Your wallet may disagree." : "Ouch. The trip remembers more than you do."}</p>
        <p className="mt-2 text-xs text-muted">Trivia only uses shared, non-sensitive trip info. Private expenses are never exposed.</p>
        <Button className="mt-5" onClick={restart}>Play again</Button>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <div className="mb-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-muted">
        <span>Question {index + 1} of {questions.length}</span>
        <span className={timeLeft <= 5 ? "text-brand-coral" : ""}>⏱ {timeLeft}s · Score {score}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
        <div className={`h-full rounded-full transition-all duration-1000 ${timeLeft <= 5 ? "bg-brand-coral" : "bg-brand-lime"}`} style={{ width: `${(timeLeft / 15) * 100}%` }} />
      </div>
      <h3 className="mt-4 font-display text-xl font-bold sm:text-2xl">{q.q}</h3>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {q.options.map((o) => {
          const isAnswer = o === q.answer;
          const isPicked = o === picked;
          const state = picked === null ? "idle" : isAnswer ? "correct" : isPicked ? "wrong" : "dim";
          return (
            <button
              key={o}
              onClick={() => pick(o)}
              disabled={picked !== null}
              className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                state === "idle" ? "border-line bg-surface-3/50 hover:border-brand-purple" :
                state === "correct" ? "border-brand-lime bg-brand-lime/15 text-brand-lime" :
                state === "wrong" ? "border-brand-coral bg-brand-coral/15 text-brand-coral" : "border-line bg-surface-3/30 text-muted"
              }`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">
            {picked === "__timeout__" ? `Time's up! Correct answer: ${q.answer}` : picked === q.answer ? "Correct! 🎉" : `Not quite. Correct answer: ${q.answer}`}
          </p>
          <Button size="sm" onClick={next}>{index + 1 >= questions.length ? "See score" : "Next question"}</Button>
        </div>
      )}
    </Card>
  );
}

/* ============================== 5. Rock Paper Scissors ============================== */
const MOVES = ["rock", "paper", "scissors"] as const;
type Move = (typeof MOVES)[number];
const MOVE_EMOJI: Record<Move, string> = { rock: "✊", paper: "✋", scissors: "✌️" };

function judge(a: Move, b: Move): "win" | "lose" | "draw" {
  if (a === b) return "draw";
  if ((a === "rock" && b === "scissors") || (a === "paper" && b === "rock") || (a === "scissors" && b === "paper")) return "win";
  return "lose";
}

function RockPaperScissors({ detail, onWin }: GameProps) {
  const members = detail.members.filter((m) => m.status === "active");
  const [opponentId, setOpponentId] = useState(members.find((m) => m.id !== detail.currentMemberId)?.id ?? members[0]?.id ?? "");
  const [bestOf, setBestOf] = useState<3 | 5>(3);
  const [score, setScore] = useState({ me: 0, opp: 0 });
  const [rounds, setRounds] = useState<{ me: Move; opp: Move; result: "win" | "lose" | "draw" }[]>([]);
  const [countdown, setCountdown] = useState<string | null>(null);
  const [matchWinner, setMatchWinner] = useState<"me" | "opp" | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const target = Math.ceil(bestOf / 2);
  const opponent = members.find((m) => m.id === opponentId);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  function resetMatch(newBestOf = bestOf) {
    timers.current.forEach(clearTimeout);
    setBestOf(newBestOf);
    setScore({ me: 0, opp: 0 });
    setRounds([]);
    setCountdown(null);
    setMatchWinner(null);
  }

  function play(move: Move) {
    if (countdown || matchWinner || !opponentId) return;
    setCountdown("Rock…");
    timers.current.push(setTimeout(() => setCountdown("Paper…"), 450));
    timers.current.push(setTimeout(() => setCountdown("Scissors…"), 900));
    timers.current.push(setTimeout(async () => {
      const opp = MOVES[Math.floor(Math.random() * 3)];
      const result = judge(move, opp);
      setCountdown(null);
      setRounds((r) => [...r, { me: move, opp, result }]);
      setScore((s) => {
        const next = { me: s.me + (result === "win" ? 1 : 0), opp: s.opp + (result === "lose" ? 1 : 0) };
        if (next.me >= target) {
          setMatchWinner("me");
          setHistory((h) => [`You beat ${opponent?.displayName ?? "opponent"} (best of ${bestOf})`, ...h].slice(0, 6));
          void onWin(detail.currentMemberId, `Best of ${bestOf}`);
        } else if (next.opp >= target) {
          setMatchWinner("opp");
          setHistory((h) => [`${opponent?.displayName ?? "Opponent"} beat you (best of ${bestOf})`, ...h].slice(0, 6));
          if (opponentId) void onWin(opponentId, `Best of ${bestOf}`);
        }
        return next;
      });
    }, 1400));
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="rps-opponent">Opponent</Label>
            <Select id="rps-opponent" value={opponentId} onChange={(e) => { setOpponentId(e.target.value); resetMatch(); }}>
              {members.filter((m) => m.id !== detail.currentMemberId).map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </Select>
          </div>
          <div>
            <Label>Match length</Label>
            <Segmented
              value={String(bestOf) as "3" | "5"}
              onChange={(v) => resetMatch(Number(v) as 3 | 5)}
              options={[{ value: "3", label: "Best of 3" }, { value: "5", label: "Best of 5" }]}
            />
          </div>
        </div>
        <div className="mt-5 flex items-center justify-center gap-6">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">You</p>
            <p className="font-display text-4xl font-black text-brand-lime">{score.me}</p>
          </div>
          <span className="text-2xl text-muted">vs</span>
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">{opponent?.displayName ?? "Opponent"}</p>
            <p className="font-display text-4xl font-black text-brand-coral">{score.opp}</p>
          </div>
        </div>
        <div className="mt-4 flex min-h-14 items-center justify-center text-center">
          {matchWinner ? (
            <p className="font-display text-2xl font-black text-brand-lime">
              {matchWinner === "me" ? "You win! 🏆" : `${opponent?.displayName} wins 🫠`}
            </p>
          ) : countdown ? (
            <p className="animate-pulse font-display text-3xl font-black">{countdown}</p>
          ) : (
            <p className="text-sm text-muted">Pick your move. Both moves reveal together.</p>
          )}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {MOVES.map((m) => (
            <button
              key={m}
              onClick={() => play(m)}
              disabled={Boolean(countdown) || Boolean(matchWinner)}
              className="flex flex-col items-center gap-1 rounded-2xl border border-line bg-surface-3/60 py-3 text-3xl transition hover:-translate-y-0.5 hover:border-brand-lime disabled:opacity-50"
              aria-label={m}
            >
              {MOVE_EMOJI[m]}
              <span className="text-[11px] font-bold uppercase tracking-wide text-muted">{m}</span>
            </button>
          ))}
        </div>
        {matchWinner && <Button className="mt-4 w-full" onClick={() => resetMatch()}>Rematch</Button>}
      </Card>
      <div className="space-y-4">
        <Card>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Rounds</p>
          {rounds.length === 0 ? <p className="text-sm text-muted">No rounds yet.</p> : (
            <ul className="space-y-2">
              {[...rounds].reverse().map((r, i) => (
                <li key={rounds.length - i} className="flex items-center justify-center gap-4 rounded-2xl bg-surface-3/60 px-3 py-2.5 text-sm">
                  <span className="text-2xl" aria-hidden>{MOVE_EMOJI[r.me]}</span>
                  <span className="text-muted">vs</span>
                  <span className="text-2xl" aria-hidden>{MOVE_EMOJI[r.opp]}</span>
                  <Badge tone={r.result === "win" ? "lime" : r.result === "lose" ? "coral" : "neutral"}>
                    {r.result === "win" ? "You win" : r.result === "lose" ? `${opponent?.displayName ?? "Opponent"} wins` : "Draw"}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Win history</p>
          {history.length === 0 ? <p className="text-sm text-muted">No finished matches yet.</p> : (
            <ul className="space-y-1.5 text-sm">{history.map((h, i) => <li key={i} className="rounded-xl bg-surface-3/60 px-3 py-2">{h}</li>)}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}

/* ============================== 6. The Decision Maker ============================== */
function DecisionMaker() {
  const [optionsText, setOptionsText] = useState("Beach\nCafe\nShopping\nMovie\nTrekking");
  const [mode, setMode] = useState<"random" | "knockout">("random");
  const [result, setResult] = useState<string | null>(null);
  const [rolling, setRolling] = useState(false);
  const [knockout, setKnockout] = useState<{ a: string; b: string }[] | null>(null);
  const [roundName, setRoundName] = useState("");

  const options = optionsText.split(/\n|,/).map((o) => o.trim()).filter(Boolean);

  function roll() {
    if (options.length < 2) return;
    setRolling(true);
    setResult(null);
    setKnockout(null);
    if (mode === "random") {
      let count = 0;
      const t = setInterval(() => {
        setResult(options[Math.floor(Math.random() * options.length)]);
        count++;
        if (count > 10) {
          clearInterval(t);
          const final = options[Math.floor(Math.random() * options.length)];
          setResult(final);
          setRolling(false);
          burst();
        }
      }, 90);
    } else {
      setRoundName("Round 1");
      setKnockout(pairUp(options));
      setRolling(false);
    }
  }

  function pairUp(list: string[]): { a: string; b: string }[] {
    const shuffled = shuffle(list);
    const pairs: { a: string; b: string }[] = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      if (i + 1 < shuffled.length) pairs.push({ a: shuffled[i], b: shuffled[i + 1] });
      else pairs.push({ a: shuffled[i], b: "BYE" });
    }
    return pairs;
  }

  function resolveKnockout(pickFrom?: string) {
    if (!knockout) return;
    const winners = knockout.map((p) => (p.b === "BYE" ? p.a : pickFrom && (pickFrom === p.a || pickFrom === p.b) ? pickFrom : Math.random() < 0.5 ? p.a : p.b));
    if (winners.length === 1) {
      setResult(winners[0]);
      setKnockout(null);
      burst();
      return;
    }
    setKnockout(pairUp(winners));
    setRoundName(`Round ${Math.floor(Math.log2(options.length)) - Math.floor(Math.log2(winners.length)) + 2}`);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <Label htmlFor="decision-options">Options (one per line)</Label>
        <textarea id="decision-options" value={optionsText} onChange={(e) => { setOptionsText(e.target.value); setResult(null); setKnockout(null); }} className="input-base min-h-[140px]" />
        <div className="mt-3 flex items-center justify-between gap-3">
          <Segmented
            value={mode}
            onChange={(m) => { setMode(m); setResult(null); setKnockout(null); }}
            options={[{ value: "random", label: "Random pick" }, { value: "knockout", label: "Knockout" }]}
          />
          <Button onClick={roll} loading={rolling} disabled={options.length < 2}>
            <Dices className="h-4 w-4" /> Decide
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">{options.length} options. {mode === "random" ? "One random winner." : "Pair by pair until one survives."}</p>
      </Card>
      <Card className="flex flex-col items-center justify-center text-center">
        {result ? (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
            <span className="text-5xl" aria-hidden>🎲</span>
            <p className="mt-3 font-display text-lg font-bold">The squad has spoken.</p>
            <p className="mt-1 font-display text-4xl font-black text-brand-lime">{result}</p>
            {mode === "random" && <Button className="mt-5" variant="soft" onClick={roll}>Roll again</Button>}
          </motion.div>
        ) : knockout ? (
          <div className="w-full">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">{roundName} · pick a winner or let fate decide</p>
            <div className="space-y-2">
              {knockout.map((p, i) => (
                <div key={`${p.a}-${p.b}-${i}`} className="flex items-center gap-2">
                  <Button variant="soft" className="flex-1" onClick={() => resolveKnockout(p.a)}>{p.a}</Button>
                  <span className="text-xs font-bold text-muted">vs</span>
                  {p.b === "BYE" ? <span className="flex-1 rounded-2xl border border-dashed border-line px-3 py-2 text-sm text-muted">BYE</span> : <Button variant="soft" className="flex-1" onClick={() => resolveKnockout(p.b)}>{p.b}</Button>}
                </div>
              ))}
            </div>
            <Button className="mt-4" onClick={() => resolveKnockout()}>Automatic knockout</Button>
          </div>
        ) : (
          <>
            <span className="text-4xl" aria-hidden>🤔</span>
            <p className="mt-3 text-sm text-muted">Add options and tap Decide. Indecisiveness ends here.</p>
          </>
        )}
      </Card>
    </div>
  );
}

/* ============================== 7. Trip Bingo ============================== */
const BINGO_TILES = [
  "Take a group selfie", "Try local food", "Watch a sunrise", "Visit a landmark", "Learn a local phrase",
  "Take a candid group photo", "Find a hidden cafe", "Watch a sunset", "Explore somewhere new", "Buy a souvenir",
  "Get lost for 10 minutes", "Try a new drink", "Take a transport selfie", "Share a meal", "Photograph a street sign",
  "Make a new friend", "Walk by the water", "Eat dessert first", "Watch a local show", "Buy a fridge magnet",
  "Take a photo at night", "Try a snack you can't pronounce", "Do a silly pose", "Thank the driver",
];

function TripBingo({ detail, onWin }: GameProps) {
  const storageKey = `contri-bingo-${detail.trip.id}`;
  const seed = useMemo(() => hashSeed(detail.trip.id), [detail.trip.id]);
  const [tiles] = useState(() => {
    const shuffled = shuffle(BINGO_TILES, seededRandom(seed)).slice(0, 24);
    return [...shuffled.slice(0, 12), "FREE SPACE", ...shuffled.slice(12)];
  });
  const [marks, setMarks] = useState<boolean[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved) as boolean[];
    } catch { /* ignore */ }
    return Array.from({ length: 25 }, (_, i) => i === 12);
  });
  const [bingo, setBingo] = useState(false);
  const [celebrated, setCelebrated] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(marks));
    } catch { /* ignore */ }
    const lines: number[][] = [];
    for (let r = 0; r < 5; r++) lines.push([0, 1, 2, 3, 4].map((c) => r * 5 + c));
    for (let c = 0; c < 5; c++) lines.push([0, 1, 2, 3, 4].map((r) => r * 5 + c));
    lines.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
    const hasLine = lines.some((line) => line.every((i) => marks[i]));
    setBingo(hasLine);
    if (hasLine && !celebrated) {
      setCelebrated(true);
      void onWin(detail.currentMemberId, `${marks.filter(Boolean).length} tiles marked`);
    }
  }, [marks, storageKey, celebrated, onWin, detail.currentMemberId]);

  function toggle(i: number) {
    if (i === 12) return;
    setMarks((m) => m.map((v, idx) => (idx === i ? !v : v)));
  }

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-lg font-bold">Trip Bingo 🎯</p>
          <p className="text-xs text-muted">Mark activities as your squad completes them. Progress is saved on this device for this trip.</p>
        </div>
        <Button variant="soft" size="sm" onClick={() => { setMarks(Array.from({ length: 25 }, (_, i) => i === 12)); setCelebrated(false); }}>
          <RotateCcw className="h-3.5 w-3.5" /> Reset board
        </Button>
      </div>
      {bingo && (
        <div className="mb-3 rounded-2xl bg-brand-lime/15 px-4 py-3 text-center">
          <p className="font-display text-2xl font-black text-brand-lime">BINGO! 🎉</p>
          <p className="text-xs text-muted">Line completed. You win Trip Bingo.</p>
        </div>
      )}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {tiles.map((tile, i) => {
          const marked = marks[i];
          return (
            <button
              key={`${tile}-${i}`}
              onClick={() => toggle(i)}
              aria-pressed={marked}
              className={`flex aspect-square flex-col items-center justify-center rounded-xl border p-1 text-center text-[9px] font-semibold leading-tight transition sm:rounded-2xl sm:text-[11px] ${
                i === 12 ? "border-brand-purple bg-brand-purple/20 text-violet-200" :
                marked ? "border-brand-lime bg-brand-lime text-ink" : "border-line bg-surface-3/50 hover:border-brand-lime/50"
              }`}
            >
              {marked && i !== 12 && <Check className="mb-0.5 h-3 w-3" aria-hidden />}
              {tile}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

/* ============================== 8. Emoji Destination ============================== */
const DESTINATIONS = [
  { emoji: "🗼🥐🎨", answer: "Paris", difficulty: "Easy" },
  { emoji: "🏖️🌴🌊", answer: "Goa", difficulty: "Easy" },
  { emoji: "🗽🍎🏙️", answer: "New York", difficulty: "Easy" },
  { emoji: "🏔️🎿☕", answer: "Manali", difficulty: "Medium" },
  { emoji: "🕌🏜️🐫", answer: "Jaipur", difficulty: "Medium" },
  { emoji: "🏯🍣🌸", answer: "Tokyo", difficulty: "Medium" },
  { emoji: "🐘🌶️🍛", answer: "Kerala", difficulty: "Medium" },
  { emoji: "☕🧇🍫", answer: "Belgium", difficulty: "Hard" },
  { emoji: "🏝️🐠🤿", answer: "Bali", difficulty: "Medium" },
  { emoji: "🦁🌅🦒", answer: "Kenya", difficulty: "Hard" },
  { emoji: "🍕🏛️🍋", answer: "Rome", difficulty: "Medium" },
  { emoji: "🎭☕🛶", answer: "Venice", difficulty: "Hard" },
  { emoji: "🐟🏝️🌺", answer: "Maldives", difficulty: "Medium" },
  { emoji: "🏰☕🌧️", answer: "London", difficulty: "Hard" },
];

function EmojiDestination({ detail, onWin }: GameProps) {
  const [difficulty, setDifficulty] = useState<"All" | "Easy" | "Medium" | "Hard">("All");
  const pool = useMemo(() => (difficulty === "All" ? DESTINATIONS : DESTINATIONS.filter((d) => d.difficulty === difficulty)), [difficulty]);
  const [rounds, setRounds] = useState(() => buildRounds(pool, true));
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const recorded = useRef(false);

  function buildRounds(source: typeof DESTINATIONS, shuffleQuestions = false) {
    const list = shuffleQuestions ? shuffle(source) : source;
    return list.slice(0, 5).map((d) => {
      const wrong = shuffle(DESTINATIONS.filter((x) => x.answer !== d.answer)).slice(0, 3).map((x) => x.answer);
      return { ...d, options: shuffle([d.answer, ...wrong]) };
    });
  }

  function changeDifficulty(d: "All" | "Easy" | "Medium" | "Hard") {
    setDifficulty(d);
    setRounds(buildRounds(d === "All" ? DESTINATIONS : DESTINATIONS.filter((x) => x.difficulty === d), true));
    setIndex(0);
    setPicked(null);
    setScore(0);
    setDone(false);
    recorded.current = false;
  }

  function restart() {
    setRounds(buildRounds(pool, true));
    setIndex(0);
    setPicked(null);
    setScore(0);
    setDone(false);
    recorded.current = false;
  }

  const r = rounds[index];

  if (!r || done) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <span className="text-5xl" aria-hidden>🌍</span>
        <h3 className="mt-3 font-display text-2xl font-bold">You scored {score} / {rounds.length}</h3>
        <p className="mt-1 text-sm text-muted">{score === rounds.length ? "Human Google Maps." : score >= 3 ? "Solid geography skills." : "Time to renew your imaginary passport."}</p>
        <Button className="mt-5" onClick={restart}>Play again</Button>
      </Card>
    );
  }

  async function pick(option: string) {
    if (picked !== null) return;
    setPicked(option);
    if (option === r.answer) setScore((s) => s + 1);
  }

  async function next() {
    if (index + 1 >= rounds.length) {
      setDone(true);
      if (!recorded.current && score > 0) {
        recorded.current = true;
        await onWin(detail.currentMemberId, `${score} of ${rounds.length} destinations guessed`);
      }
    } else {
      setIndex((i) => i + 1);
      setPicked(null);
    }
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          size="sm"
          value={difficulty}
          onChange={changeDifficulty}
          options={[
            { value: "All", label: "All" },
            { value: "Easy", label: "Easy" },
            { value: "Medium", label: "Medium" },
            { value: "Hard", label: "Hard" },
          ]}
        />
        <span className="text-xs font-bold uppercase tracking-wider text-muted">Round {index + 1} / {rounds.length} · Score {score}</span>
      </div>
      <div className="mt-5 rounded-2xl bg-gradient-to-br from-brand-blue/20 to-brand-pink/15 py-6 text-center">
        <p className="text-5xl tracking-widest sm:text-6xl" aria-hidden>{r.emoji}</p>
        <p className="mt-2 text-xs font-bold uppercase tracking-wider text-muted">Which destination is this?</p>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {r.options.map((o) => {
          const isAnswer = o === r.answer;
          const isPicked = o === picked;
          const state = picked === null ? "idle" : isAnswer ? "correct" : isPicked ? "wrong" : "dim";
          return (
            <button
              key={o}
              onClick={() => pick(o)}
              disabled={picked !== null}
              className={`rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition ${
                state === "idle" ? "border-line bg-surface-3/50 hover:border-brand-purple" :
                state === "correct" ? "border-brand-lime bg-brand-lime/15 text-brand-lime" :
                state === "wrong" ? "border-brand-coral bg-brand-coral/15 text-brand-coral" : "border-line bg-surface-3/30 text-muted"
              }`}
            >
              {o}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">{picked === r.answer ? "Correct! 🎉" : `It was ${r.answer}.`}</p>
          <Button size="sm" onClick={next}>{index + 1 >= rounds.length ? "See score" : "Next"}</Button>
        </div>
      )}
    </Card>
  );
}
