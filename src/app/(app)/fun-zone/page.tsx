"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { useFetch } from "@/hooks/useApi";
import { coverGradient } from "@/lib/constants/categories";
import type { TripSummary } from "@/types/api";

const GAME_LIST = [
  { emoji: "🎡", name: "Spin the Squad" },
  { emoji: "💰", name: "Guess the Bill" },
  { emoji: "👀", name: "Who's Most Likely To?" },
  { emoji: "🧠", name: "Trip Trivia" },
  { emoji: "✊", name: "Rock Paper Scissors" },
  { emoji: "🎲", name: "The Decision Maker" },
  { emoji: "🎯", name: "Trip Bingo" },
  { emoji: "🌍", name: "Emoji Destination" },
];

export default function FunZonePage() {
  const { data, loading, error } = useFetch<TripSummary[]>("/api/trips");
  const trips = (data ?? []).filter((t) => !t.trip.isArchived && t.trip.settings.gamesEnabled);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl font-black">Fun Zone 🎮</h1>
        <p className="mt-1 text-sm text-muted">Because splitting bills shouldn&apos;t be the only thing we do together.</p>
      </div>

      <Card className="bg-gradient-to-br from-brand-purple/20 to-transparent">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Eight games. Zero money involved.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {GAME_LIST.map((g) => (
            <span key={g.name} className="rounded-2xl bg-surface-3/70 px-3 py-1.5 text-xs font-semibold">{g.emoji} {g.name}</span>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">Games award XP only. Results never create a payment obligation, change a balance or force anyone to pay.</p>
      </Card>

      <div>
        <h2 className="mb-3 font-display text-2xl font-bold">Pick a trip to play</h2>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
        ) : error ? (
          <EmptyState emoji="📡" title="Could not load trips" hint={error} />
        ) : trips.length === 0 ? (
          <EmptyState emoji="🎮" title="No game-ready trips yet" hint="Create a trip (games are on by default) or turn games on for an existing trip." action={<Link href="/trips/new"><Button>Create a trip</Button></Link>} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {trips.map((s) => (
              <Card key={s.trip.id} className="p-0">
                <div className="flex items-center gap-4 p-4">
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: coverGradient(s.trip.cover) }} aria-hidden>{s.trip.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-lg font-bold">{s.trip.name}</p>
                    <p className="truncate text-xs text-muted">{s.memberCount} members · {s.expenseCount} expenses</p>
                    <Badge tone={s.trip.status === "active" ? "lime" : "neutral"} className="mt-1.5">{s.trip.status}</Badge>
                  </div>
                  <Link href={`/trips/${s.trip.id}?tab=games`}>
                    <Button size="sm">Play <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
