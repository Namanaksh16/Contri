"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import type { TripSummary } from "@/types/api";

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function collectTravelDays(trips: TripSummary[], year: number): Set<string> {
  const days = new Set<string>();
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  for (const s of trips) {
    if (s.trip.isArchived) continue;
    const rawStart = s.trip.startDate?.slice(0, 10);
    const rawEnd = s.trip.endDate?.slice(0, 10) ?? rawStart;
    if (!rawStart) continue;
    const start = rawStart < yearStart ? yearStart : rawStart;
    const end = (rawEnd ?? rawStart) > yearEnd ? yearEnd : (rawEnd ?? rawStart);
    if (start > end) continue;

    const cur = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    while (cur <= last) {
      days.add(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }
  return days;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function TravelCalendarCard({ trips }: { trips: TripSummary[] }) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const unlocked = currentYear >= 2027;
  const [month, setMonth] = useState(now.getMonth());

  const travelDays = useMemo(() => collectTravelDays(trips, currentYear), [trips, currentYear]);
  const totalDaysInYear = daysInYear(currentYear);

  if (!unlocked) {
    return (
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-purple/20 text-violet-300">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <p className="font-display text-lg font-bold">Year Travel Calendar</p>
            <p className="text-xs text-muted">Track travelled days ({totalDaysInYear} days/year) &amp; unscheduled dates</p>
          </div>
        </div>
        <Badge tone="purple" className="gap-1.5 px-3 py-1.5 text-xs">
          <Sparkles className="h-3.5 w-3.5" /> Feature coming soon · Unlocks 01/01/2027
        </Badge>
      </Card>
    );
  }

  const firstDayOfWeek = new Date(currentYear, month, 1).getDay();
  const daysInMonth = new Date(currentYear, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-lime/15 text-brand-lime">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <p className="font-display text-lg font-bold">{currentYear} Travel Calendar</p>
            <p className="text-xs text-muted">
              <span className="font-bold text-brand-lime">{travelDays.size} / {totalDaysInYear}</span> days travelled this year
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonth((m) => (m === 0 ? 11 : m - 1))}
            aria-label="Previous month"
            className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-surface-3/60 text-muted hover:text-fg"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[100px] text-center font-display text-sm font-bold">
            {MONTH_NAMES[month]}
          </span>
          <button
            type="button"
            onClick={() => setMonth((m) => (m === 11 ? 0 : m + 1))}
            aria-label="Next month"
            className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-surface-3/60 text-muted hover:text-fg"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1 text-[10px] font-bold uppercase tracking-wider text-muted">{d}</span>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <span key={`empty-${idx}`} />;
          const iso = `${currentYear}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const hasTrip = travelDays.has(iso);
          return (
            <span
              key={iso}
              title={hasTrip ? "Trip planned" : "No trip planned"}
              className={`grid h-8 place-items-center rounded-xl text-xs font-semibold transition ${
                hasTrip
                  ? "bg-brand-lime text-ink font-bold"
                  : "bg-surface-3/40 text-muted/60 line-through"
              }`}
            >
              {day}
            </span>
          );
        })}
      </div>
    </Card>
  );
}
