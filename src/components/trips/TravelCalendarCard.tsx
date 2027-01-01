"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Sparkles, Users, X } from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/calculations/money";
import { formatDateRange } from "@/lib/utils";
import type { TripSummary } from "@/types/api";

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function collectTripsByDate(trips: TripSummary[], year: number): Map<string, TripSummary[]> {
  const map = new Map<string, TripSummary[]>();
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
      const iso = cur.toISOString().slice(0, 10);
      const list = map.get(iso);
      if (list) {
        list.push(s);
      } else {
        map.set(iso, [s]);
      }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }
  return map;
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
  const [displayYear, setDisplayYear] = useState(currentYear);
  const [month, setMonth] = useState(now.getMonth());
  const [hoveredIso, setHoveredIso] = useState<string | null>(null);
  const [selectedIso, setSelectedIso] = useState<string | null>(null);

  const tripsByDate = useMemo(() => collectTripsByDate(trips, displayYear), [trips, displayYear]);
  const totalDaysInYear = daysInYear(displayYear);

  // Also allow quick jumping to previous years that have trips (e.g. 2026)
  const availableYears = useMemo(() => {
    const years = new Set<number>([currentYear]);
    for (const t of trips) {
      if (t.trip.startDate) {
        const y = Number(t.trip.startDate.slice(0, 4));
        if (!Number.isNaN(y) && y >= 2020 && y <= currentYear + 1) years.add(y);
      }
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [trips, currentYear]);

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

  function prevMonth() {
    if (month === 0) {
      setMonth(11);
      setDisplayYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 11) {
      setMonth(0);
      setDisplayYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  }

  const firstDayOfWeek = new Date(displayYear, month, 1).getDay();
  const daysInMonth = new Date(displayYear, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <Card className="overflow-visible">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand-lime/15 text-brand-lime">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <p className="font-display text-lg font-bold">{displayYear} Travel Calendar</p>
            <p className="text-xs text-muted">
              <span className="font-bold text-brand-lime">{tripsByDate.size} / {totalDaysInYear}</span> days travelled in {displayYear}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableYears.length > 1 && (
            <div className="flex items-center gap-1 rounded-xl border border-line bg-surface-3/40 p-0.5">
              {availableYears.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setDisplayYear(y)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                    displayYear === y ? "bg-brand-lime text-ink" : "text-muted hover:text-fg"
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Previous month"
            className="grid h-8 w-8 place-items-center rounded-xl border border-line bg-surface-3/60 text-muted hover:text-fg"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[118px] text-center font-display text-sm font-bold">
            {MONTH_NAMES[month]} {displayYear}
          </span>
          <button
            type="button"
            onClick={nextMonth}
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
          const iso = `${displayYear}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const dayTrips = tripsByDate.get(iso) ?? [];
          const hasTrip = dayTrips.length > 0;
          const isHovered = hoveredIso === iso;
          const isSelected = selectedIso === iso;
          const col = idx % 7;

          if (!hasTrip) {
            return (
              <span
                key={iso}
                title="No trip planned"
                className="grid h-10 place-items-center rounded-xl bg-surface-3/40 text-xs font-semibold text-muted/60 line-through"
              >
                {day}
              </span>
            );
          }

          return (
            <div
              key={iso}
              className="relative"
              onMouseEnter={() => setHoveredIso(iso)}
              onMouseLeave={() => setHoveredIso((cur) => (cur === iso ? null : cur))}
            >
              <button
                type="button"
                onClick={() => setSelectedIso((cur) => (cur === iso ? null : iso))}
                aria-expanded={isSelected}
                aria-label={`${day} ${MONTH_NAMES[month]}: ${dayTrips.map((t) => t.trip.name).join(", ")}`}
                className={`relative flex h-10 w-full flex-col items-center justify-center rounded-xl bg-brand-lime text-ink font-bold transition-transform duration-150 ${
                  isHovered || isSelected
                    ? "z-30 scale-125 shadow-lg ring-2 ring-brand-forest"
                    : "hover:z-30 hover:scale-125 hover:shadow-lg"
                }`}
              >
                <span className="text-[10px] leading-none">{day}</span>
                <span className="mt-0.5 text-xs leading-none">
                  {dayTrips.slice(0, 2).map((t) => t.trip.emoji).join("")}
                </span>
              </button>

              {isHovered && (
                <div
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-40 mb-2.5 hidden w-56 rounded-2xl border border-line bg-surface-2 p-3 text-left shadow-pop sm:block ${
                    col <= 1 ? "left-0" : col >= 5 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  <div className="space-y-2.5">
                    {dayTrips.map((t) => (
                      <div key={t.trip.id} className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">{t.trip.emoji}</span>
                          <p className="truncate text-xs font-bold text-fg">{t.trip.name}</p>
                        </div>
                        {t.trip.destination && (
                          <p className="flex items-center gap-1 truncate text-[11px] text-muted">
                            <MapPin className="h-3 w-3 shrink-0 text-brand-lime" aria-hidden />
                            {t.trip.destination}
                          </p>
                        )}
                        <p className="text-[11px] text-muted">
                          {formatDateRange(t.trip.startDate, t.trip.endDate)}
                        </p>
                        <div className="flex items-center justify-between pt-0.5 text-[11px]">
                          <span className="flex items-center gap-1 text-muted">
                            <Users className="h-3 w-3" aria-hidden />
                            {t.memberCount}
                          </span>
                          <span className="num font-semibold text-brand-lime">
                            {formatMoney(t.totalMinor, t.trip.baseCurrency)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {selectedIso && (tripsByDate.get(selectedIso)?.length ?? 0) > 0 && (
        <div className="mt-4 rounded-2xl border border-brand-lime/35 bg-surface p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-lime">
              {new Date(`${selectedIso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </p>
            <button
              type="button"
              onClick={() => setSelectedIso(null)}
              aria-label="Close trip info"
              className="grid h-6 w-6 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {(tripsByDate.get(selectedIso) ?? []).map((t) => (
              <div key={t.trip.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-fg">
                    <span>{t.trip.emoji}</span>
                    <span className="truncate">{t.trip.name}</span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    {t.trip.destination && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-brand-lime" aria-hidden />
                        {t.trip.destination}
                      </span>
                    )}
                    <span>{formatDateRange(t.trip.startDate, t.trip.endDate)}</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" aria-hidden />
                      {t.memberCount}
                    </span>
                    <span className="num font-semibold text-brand-lime">
                      {formatMoney(t.totalMinor, t.trip.baseCurrency)}
                    </span>
                  </p>
                </div>
                <Link
                  href={`/trips/${t.trip.id}`}
                  className="shrink-0 rounded-lg bg-brand-forest px-3 py-1.5 text-xs font-semibold text-paper hover:opacity-90"
                >
                  Open trip →
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
