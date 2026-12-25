"use client";

import { AchievementsGrid } from "@/components/trips/AchievementsTab";
import { Card } from "@/components/ui/primitives";
import { XP_RULES } from "@/lib/achievements";

export default function AchievementsPage() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Trophy cabinet</p>
        <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">Achievements 🏆</h1>
        <p className="mt-1 text-sm text-muted">Every badge comes from verified backend activity. No XP farming, no rewards for spending more.</p>
      </div>

      <AchievementsGrid />

      <Card>
        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">How XP works</p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {XP_RULES.map((r) => (
            <li key={r.action} className="flex items-center justify-between rounded-2xl bg-surface-3/60 px-4 py-2.5 text-sm">
              <span>{r.action}</span>
              <span className="font-display font-bold text-brand-lime">+{r.xp} XP</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          Each action is recorded once per real event on the server. Creating and deleting the same expense again earns nothing new. Achievements never reward overspending, borrowing or delaying payments.
        </p>
      </Card>
    </div>
  );
}
