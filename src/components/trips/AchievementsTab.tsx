"use client";

import { Award, Lock } from "lucide-react";
import { Card, Progress, Skeleton } from "@/components/ui/primitives";
import { useFetch } from "@/hooks/useApi";
import { RARITY_STYLE } from "@/lib/achievements";
import { cn } from "@/lib/utils";

interface AchievementsResponse {
  achievements: { code: string; name: string; description: string; how: string; icon: string; rarity: keyof typeof RARITY_STYLE; xp: number; unlocked: boolean; unlockedAt: string | null }[];
  unlockedCount: number;
  totalCount: number;
  xp: number;
  level: { level: number; title: string; progress: number; next: number };
}

export function AchievementsGrid({ compact = false }: { compact?: boolean }) {
  const { data, loading, error } = useFetch<AchievementsResponse>("/api/achievements");

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-40" />)}
      </div>
    );
  }
  if (error || !data) return <p className="text-sm text-brand-coral">{error ?? "Could not load achievements."}</p>;

  return (
    <div className="space-y-5">
      {!compact && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted">Your progress</p>
              <p className="mt-1 font-display text-2xl font-bold">Level {data.level.level} · {data.level.title}</p>
            </div>
            <div className="text-right">
              <p className="font-display text-2xl font-bold text-brand-lime">{data.xp} XP</p>
              <p className="text-xs text-muted">{data.unlockedCount} of {data.totalCount} badges unlocked</p>
            </div>
          </div>
          <Progress className="mt-4" value={data.level.progress} tone="lime" />
          <p className="mt-1.5 text-xs text-muted">{data.level.next > 0 ? `${data.level.next} XP to the next level` : "Top level reached. CEO of Hisab Kitab."}</p>
        </Card>
      )}

      <div className={cn("grid gap-3", compact ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4")}>
        {data.achievements.map((a) => {
          const r = RARITY_STYLE[a.rarity];
          return (
            <Card key={a.code} className={cn("relative overflow-hidden p-4 text-center transition", a.unlocked ? "" : "bg-surface-2/50")}>
              {a.unlocked && a.rarity === "secret" && <span aria-hidden className="holo absolute inset-x-0 top-0 h-1" />}
              <div
                className={cn(
                  "mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br text-3xl",
                  a.unlocked ? r.ring : "from-surface-3 to-surface-3 text-muted",
                  !a.unlocked && "opacity-50",
                )}
                aria-hidden
              >
                {a.unlocked ? a.icon : <Lock className="h-6 w-6" />}
              </div>
              <p className="mt-3 font-display text-sm font-bold leading-tight">{a.name}</p>
              <span className={cn("mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", r.chip)}>{r.label}</span>
              <p className="mt-2 text-xs leading-snug text-muted">{a.unlocked ? a.description : a.how}</p>
              {a.unlocked ? (
                <p className="mt-2 flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wide text-brand-lime"><Award className="h-3 w-3" /> +{a.xp} XP earned</p>
              ) : (
                <p className="mt-2 text-[10px] text-muted">Locked</p>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function AchievementsTab({ detail }: { detail: { trip: { settings: { achievementsEnabled: boolean } } } }) {
  if (!detail.trip.settings.achievementsEnabled) {
    return <Card className="text-center text-sm text-muted">Achievements are turned off for this trip in trip settings.</Card>;
  }
  return <AchievementsGrid compact />;
}
