"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Pause, Play, RotateCcw, Share2, Sparkles } from "lucide-react";
import { Avatar, Button, Modal } from "@/components/ui/primitives";
import { useToast } from "@/components/providers";
import { formatMoney } from "@/lib/calculations/money";
import type { TripSummary } from "@/types/api";

interface Coord {
  lat: number;
  lon: number;
}

const CITY_COORDS: Record<string, Coord> = {
  mumbai: { lat: 19.076, lon: 72.8777 },
  girgaon: { lat: 18.9543, lon: 72.8152 },
  pune: { lat: 18.5204, lon: 73.8567 },
  lonavala: { lat: 18.7557, lon: 73.4091 },
  alibaug: { lat: 18.6414, lon: 72.8722 },
  mahabaleshwar: { lat: 17.9307, lon: 73.6477 },
  goa: { lat: 15.2993, lon: 74.124 },
  delhi: { lat: 28.6139, lon: 77.209 },
  jaipur: { lat: 26.9124, lon: 75.7873 },
  udaipur: { lat: 24.5854, lon: 73.7125 },
  jodhpur: { lat: 26.2389, lon: 73.0243 },
  manali: { lat: 32.2432, lon: 77.1892 },
  shimla: { lat: 31.1048, lon: 77.1734 },
  kasol: { lat: 32.01, lon: 77.315 },
  rishikesh: { lat: 30.0869, lon: 78.2676 },
  leh: { lat: 34.1526, lon: 77.5771 },
  ladakh: { lat: 34.1526, lon: 77.5771 },
  bengaluru: { lat: 12.9716, lon: 77.5946 },
  bangalore: { lat: 12.9716, lon: 77.5946 },
  coorg: { lat: 12.3375, lon: 75.8069 },
  mysore: { lat: 12.2958, lon: 76.6394 },
  ooty: { lat: 11.4102, lon: 76.695 },
  munnar: { lat: 10.0889, lon: 77.0595 },
  kochi: { lat: 9.9312, lon: 76.2673 },
  kerala: { lat: 10.8505, lon: 76.2711 },
  chennai: { lat: 13.0827, lon: 80.2707 },
  pondicherry: { lat: 11.9416, lon: 79.8083 },
  hyderabad: { lat: 17.385, lon: 78.4867 },
  kolkata: { lat: 22.5726, lon: 88.3639 },
  darjeeling: { lat: 27.041, lon: 88.2663 },
  gangtok: { lat: 27.3314, lon: 88.6138 },
  shillong: { lat: 25.5788, lon: 91.8933 },
  varanasi: { lat: 25.3176, lon: 82.9739 },
  agra: { lat: 27.1767, lon: 78.0081 },
  ahmedabad: { lat: 23.0225, lon: 72.5714 },
  surat: { lat: 21.1702, lon: 72.8311 },
  nashik: { lat: 19.9975, lon: 73.7898 },
  andaman: { lat: 11.7401, lon: 92.6586 },
  dubai: { lat: 25.2048, lon: 55.2708 },
  bangkok: { lat: 13.7563, lon: 100.5018 },
  singapore: { lat: 1.3521, lon: 103.8198 },
  bali: { lat: -8.3405, lon: 115.092 },
};

function resolveCoord(destination: string, fallbackIndex: number): Coord {
  const clean = destination.trim().toLowerCase();
  for (const [key, coord] of Object.entries(CITY_COORDS)) {
    if (clean.includes(key)) return coord;
  }
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) % 10000;
  }
  return {
    lat: 13 + ((hash + fallbackIndex * 137) % 18),
    lon: 72 + (((hash >> 3) + fallbackIndex * 97) % 16),
  };
}

function haversineKm(a: Coord, b: Coord): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const c = s1 * s1 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * s2 * s2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c)));
}

function calcTripDays(start: string | null, end: string | null): number {
  if (!start) return 1;
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : s;
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000) + 1);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const CANVAS_W = 720;
const CANVAS_H = 960;

export function TravelTimelineModal({
  open,
  onClose,
  trips,
  currentUserName,
}: {
  open: boolean;
  onClose: () => void;
  trips: TripSummary[];
  currentUserName: string;
}) {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedMember, setSelectedMember] = useState<string>("__me__");
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0); // 0..1
  const [exporting, setExporting] = useState(false);

  const memberOptions = useMemo(() => {
    const map = new Map<string, { name: string; emoji: string; color: string; count: number }>();
    for (const t of trips) {
      for (const m of t.members) {
        const key = m.displayName.trim().toLowerCase();
        const existing = map.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(key, { name: m.displayName, emoji: m.emoji, color: m.avatarColor, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [trips]);

  const activeName =
    selectedMember === "__me__"
      ? currentUserName
      : memberOptions.find((m) => m.name.toLowerCase() === selectedMember)?.name ?? currentUserName;

  const memberTrips = useMemo(() => {
    const filtered =
      selectedMember === "__me__"
        ? trips
        : trips.filter((t) =>
            t.members.some((m) => m.displayName.trim().toLowerCase() === selectedMember),
          );
    return [...filtered].sort((a, b) => {
      const da = a.trip.startDate ?? a.trip.createdAt;
      const db = b.trip.startDate ?? b.trip.createdAt;
      return da.localeCompare(db);
    });
  }, [trips, selectedMember]);

  const timeline = useMemo(() => {
    const stops = memberTrips.map((t, idx) => {
      const label = t.trip.destination?.trim() || t.trip.name;
      const coord = resolveCoord(label, idx + 1);
      const days = calcTripDays(t.trip.startDate, t.trip.endDate);
      return { summary: t, label, coord, days };
    });

    let totalKm = 0;
    const legDistances: number[] = [];
    for (let i = 0; i < stops.length; i += 1) {
      if (i === 0) {
        const d = haversineKm(CITY_COORDS.mumbai, stops[i].coord);
        const leg = d > 15 ? d : 25;
        legDistances.push(leg);
        totalKm += leg;
      } else {
        const d = haversineKm(stops[i - 1].coord, stops[i].coord);
        const leg = Math.max(15, d);
        legDistances.push(leg);
        totalKm += leg;
      }
    }

    const totalDays = stops.reduce((s, st) => s + st.days, 0);
    const uniquePlaces = new Set(stops.map((s) => s.label.toLowerCase())).size;
    const totalGroupSpend = stops.reduce((s, st) => s + st.summary.totalMinor, 0);
    const currency = stops[0]?.summary.trip.baseCurrency ?? "INR";

    // Project stops onto normalized map space (0..CANVAS_W, 0..CANVAS_H)
    const lats = stops.map((s) => s.coord.lat);
    const lons = stops.map((s) => s.coord.lon);
    const minLat = Math.min(...lats, 10) - 2.5;
    const maxLat = Math.max(...lats, 32) + 2.5;
    const minLon = Math.min(...lons, 70) - 2.5;
    const maxLon = Math.max(...lons, 88) + 2.5;

    const points = stops.map((s, i) => {
      const x = 110 + ((s.coord.lon - minLon) / Math.max(1, maxLon - minLon)) * (CANVAS_W - 220);
      const y = CANVAS_H - 220 - ((s.coord.lat - minLat) / Math.max(1, maxLat - minLat)) * (CANVAS_H - 460);
      return { ...s, x, y, legKm: legDistances[i] ?? 0 };
    });

    const durationMs = Math.max(9000, 4000 + stops.length * 2400 + 3000);
    return { stops, points, totalKm, totalDays, uniquePlaces, totalGroupSpend, currency, durationMs };
  }, [memberTrips]);

  // Draw a single animation frame at progress p (0..1)
  const drawFrame = useCallback(
    (p: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const pts = timeline.points;
      const n = pts.length;

      // Background dark map gradient
      const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      bg.addColorStop(0, "#07100D");
      bg.addColorStop(1, "#0D1A15");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      if (n === 0) return;

      // Compute camera (pan + zoom) based on animation phase
      // Phase A (0.00 -> 0.16): Intro zoom-out
      // Phase B (0.16 -> 0.78): Fly from stop 0 -> stop n-1
      // Phase C (0.78 -> 1.00): Zoom out to show full route & final stats
      const introEnd = 0.16;
      const routeEnd = 0.78;

      let camX = CANVAS_W / 2;
      let camY = CANVAS_H / 2;
      let zoom = 1;
      let routeProgress = 0; // 0..max(1, n-1)
      let activeIdx = 0;

      if (p < introEnd) {
        const t = easeInOutCubic(p / introEnd);
        camX = lerp(CANVAS_W / 2, pts[0].x, t);
        camY = lerp(CANVAS_H / 2, pts[0].y, t);
        zoom = lerp(1.0, 1.55, t);
      } else if (p < routeEnd) {
        const t = (p - introEnd) / (routeEnd - introEnd);
        if (n === 1) {
          camX = pts[0].x;
          camY = pts[0].y;
          zoom = 1.65;
          routeProgress = 1;
        } else {
          const segFloat = t * (n - 1);
          const idx = Math.min(n - 2, Math.floor(segFloat));
          const segT = easeInOutCubic(segFloat - idx);
          camX = lerp(pts[idx].x, pts[idx + 1].x, segT);
          camY = lerp(pts[idx].y, pts[idx + 1].y, segT);
          zoom = 1.55 + Math.sin(segT * Math.PI) * 0.18;
          routeProgress = idx + segT;
          activeIdx = segT > 0.55 ? idx + 1 : idx;
        }
      } else {
        const t = easeInOutCubic((p - routeEnd) / (1 - routeEnd));
        const last = pts[n - 1];
        camX = lerp(last.x, CANVAS_W / 2, t);
        camY = lerp(last.y, CANVAS_H / 2, t);
        zoom = lerp(1.55, 1.0, t);
        routeProgress = Math.max(1, n - 1);
        activeIdx = n - 1;
      }

      // World transform (camera)
      ctx.save();
      ctx.translate(CANVAS_W / 2, CANVAS_H / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-camX, -camY);

      // Map coordinate grid
      ctx.strokeStyle = "rgba(212, 245, 104, 0.06)";
      ctx.lineWidth = 1;
      for (let gx = -400; gx <= CANVAS_W + 400; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, -400);
        ctx.lineTo(gx, CANVAS_H + 400);
        ctx.stroke();
      }
      for (let gy = -400; gy <= CANVAS_H + 400; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(-400, gy);
        ctx.lineTo(CANVAS_W + 400, gy);
        ctx.stroke();
      }

      // Subtle topographic rings
      ctx.strokeStyle = "rgba(22, 75, 54, 0.25)";
      for (let r = 120; r <= 600; r += 120) {
        ctx.beginPath();
        ctx.arc(CANVAS_W / 2, CANVAS_H / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw animated route path
      if (n > 1 && p >= introEnd) {
        // Glow under-stroke
        ctx.save();
        ctx.strokeStyle = "rgba(212, 245, 104, 0.25)";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 0; i < n - 1; i += 1) {
          if (routeProgress >= i + 1) {
            ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
          } else if (routeProgress > i) {
            const st = routeProgress - i;
            ctx.lineTo(lerp(pts[i].x, pts[i + 1].x, st), lerp(pts[i].y, pts[i + 1].y, st));
          }
        }
        ctx.stroke();
        ctx.restore();

        // Crisp neon lime route
        ctx.strokeStyle = "#D4F568";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 0; i < n - 1; i += 1) {
          if (routeProgress >= i + 1) {
            ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
          } else if (routeProgress > i) {
            const st = routeProgress - i;
            ctx.lineTo(lerp(pts[i].x, pts[i + 1].x, st), lerp(pts[i].y, pts[i + 1].y, st));
          }
        }
        ctx.stroke();
      }

      // Draw destination pins
      const pulse = 0.5 + 0.5 * Math.sin(p * Math.PI * 16);
      for (let i = 0; i < n; i += 1) {
        const pt = pts[i];
        const visited = p >= introEnd && (n === 1 || routeProgress >= i - 0.05);
        if (!visited && p < routeEnd) continue;

        const isCurrent = i === activeIdx && p >= introEnd && p < routeEnd;
        if (isCurrent) {
          ctx.fillStyle = `rgba(212, 245, 104, ${0.15 + pulse * 0.2})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 18 + pulse * 8, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = "#D4F568";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isCurrent ? 8 : 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#07100D";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fill();

        // City label
        ctx.font = "600 13px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "#F5F4EE";
        ctx.fillText(`${pt.summary.trip.emoji} ${pt.label}`, pt.x, pt.y - 16);
      }

      // Moving traveller dot along the active leg
      if (n > 1 && p >= introEnd && p < routeEnd) {
        const idx = Math.min(n - 2, Math.floor(routeProgress));
        const st = routeProgress - idx;
        const mx = lerp(pts[idx].x, pts[idx + 1].x, st);
        const my = lerp(pts[idx].y, pts[idx + 1].y, st);
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(mx, my, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // HUD Overlay (always crisp on screen)
      // Top pill
      ctx.save();
      roundRect(ctx, 28, 28, CANVAS_W - 56, 86, 20);
      ctx.fillStyle = "rgba(10, 18, 15, 0.82)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#D4F568";
      ctx.font = "700 12px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("CONTRI TRAVEL TIMELINE", 48, 56);

      ctx.fillStyle = "#F5F4EE";
      ctx.font = "700 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(`${activeName}'s ${new Date().getFullYear()} Recap`, 48, 88);
      ctx.restore();

      // Bottom Card (changes per phase)
      ctx.save();
      roundRect(ctx, 28, CANVAS_H - 188, CANVAS_W - 56, 158, 24);
      ctx.fillStyle = "rgba(10, 18, 15, 0.88)";
      ctx.fill();
      ctx.strokeStyle = "rgba(212, 245, 104, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (p < introEnd) {
        ctx.fillStyle = "#D4F568";
        ctx.font = "700 14px system-ui, -apple-system, sans-serif";
        ctx.fillText("STARTING YOUR ROUTE...", 52, CANVAS_H - 142);
        ctx.fillStyle = "#F5F4EE";
        ctx.font = "700 32px system-ui, -apple-system, sans-serif";
        ctx.fillText(`${timeline.stops.length} Trips · ${timeline.uniquePlaces} Places`, 52, CANVAS_H - 96);
        ctx.fillStyle = "rgba(245, 244, 238, 0.72)";
        ctx.font = "500 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(`${timeline.totalDays} days on the road`, 52, CANVAS_H - 60);
      } else if (p < routeEnd) {
        const stop = pts[activeIdx];
        ctx.fillStyle = "#D4F568";
        ctx.font = "700 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(`STOP ${activeIdx + 1} OF ${n}`, 52, CANVAS_H - 142);
        ctx.fillStyle = "#F5F4EE";
        ctx.font = "700 30px system-ui, -apple-system, sans-serif";
        ctx.fillText(`${stop.summary.trip.emoji} ${stop.summary.trip.name}`, 52, CANVAS_H - 98);
        ctx.fillStyle = "rgba(245, 244, 238, 0.78)";
        ctx.font = "500 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `📍 ${stop.label}  ·  ${stop.days}d  ·  ~${stop.legKm} km  ·  ${formatMoney(stop.summary.totalMinor, stop.summary.trip.baseCurrency)}`,
          52,
          CANVAS_H - 60,
        );
      } else {
        ctx.fillStyle = "#D4F568";
        ctx.font = "700 14px system-ui, -apple-system, sans-serif";
        ctx.fillText("YEAR COMPLETE", 52, CANVAS_H - 144);
        ctx.fillStyle = "#F5F4EE";
        ctx.font = "700 32px system-ui, -apple-system, sans-serif";
        ctx.fillText(`~${timeline.totalKm.toLocaleString("en-IN")} km travelled`, 52, CANVAS_H - 100);
        ctx.fillStyle = "rgba(245, 244, 238, 0.8)";
        ctx.font = "500 18px system-ui, -apple-system, sans-serif";
        ctx.fillText(
          `${timeline.stops.length} trips  ·  ${timeline.totalDays} days  ·  ${formatMoney(timeline.totalGroupSpend, timeline.currency)} spent`,
          52,
          CANVAS_H - 60,
        );
      }
      ctx.restore();
    },
    [activeName, timeline],
  );

  // Animation loop
  useEffect(() => {
    if (!open || timeline.stops.length === 0) return;
    drawFrame(progress);
    if (!playing) return;

    let raf = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setProgress((prev) => {
        const next = Math.min(1, prev + dt / timeline.durationMs);
        drawFrame(next);
        if (next >= 1) setPlaying(false);
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, playing, timeline.stops.length, timeline.durationMs, drawFrame, progress]);

  // Reset when modal opens or member switches
  useEffect(() => {
    if (open) {
      setProgress(0);
      setPlaying(true);
    }
  }, [open, selectedMember]);

  async function downloadVideo() {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === "undefined" || !canvas.captureStream) {
      toast("Video export is not supported in this browser. Try Chrome or Edge.", "error");
      return;
    }
    setExporting(true);
    setPlaying(false);
    setProgress(0);

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const done = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      });

      recorder.start();
      const start = performance.now();
      const totalMs = Math.min(timeline.durationMs, 12000);

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const p = Math.min(1, (now - start) / totalMs);
          drawFrame(p);
          setProgress(p);
          if (p < 1) {
            requestAnimationFrame(step);
          } else {
            resolve();
          }
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      const blob = await done;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `contri-timeline-${activeName.toLowerCase().replace(/\s+/g, "-")}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Timeline video downloaded!");
    } catch {
      toast("Could not export video in this browser.", "error");
    } finally {
      setExporting(false);
    }
  }

  function shareText(): string {
    const stopsList = timeline.stops
      .map((s, i) => `${i + 1}. ${s.summary.trip.emoji} ${s.label} (${s.days}d)`)
      .join("\n");
    return [
      `🗺️ ${activeName}'s Contri Travel Timeline`,
      `✈️ ${timeline.stops.length} trips · 📍 ${timeline.uniquePlaces} places · 📅 ${timeline.totalDays} days · 🛣️ ~${timeline.totalKm.toLocaleString("en-IN")} km`,
      "",
      stopsList,
      "",
      "Tracked with Contri 💚",
    ].join("\n");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Travel Timeline"
      subtitle="Animated route recap for each squad member."
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        {/* Member selector */}
        <div>
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            Select member timeline
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedMember("__me__")}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                selectedMember === "__me__"
                  ? "border-brand-lime bg-brand-lime/15 text-fg"
                  : "border-line bg-surface-2 text-muted hover:text-fg"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-lime" aria-hidden />
              All my trips ({currentUserName.split(" ")[0]})
            </button>
            {memberOptions.map((m) => {
              const key = m.name.trim().toLowerCase();
              const active = selectedMember === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedMember(key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-brand-lime bg-brand-lime/15 text-fg"
                      : "border-line bg-surface-2 text-muted hover:text-fg"
                  }`}
                >
                  <Avatar name={m.name} color={m.color} emoji={m.emoji} size="xs" />
                  <span>{m.name}</span>
                  <span className="text-[10px] opacity-70">({m.count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {timeline.stops.length === 0 ? (
          <div className="rounded-2xl border border-line bg-surface p-8 text-center">
            <p className="text-3xl">🗺️</p>
            <p className="mt-2 font-display text-lg font-semibold">No trips yet for {activeName}</p>
            <p className="mt-1 text-sm text-muted">Create or join a trip with destinations to unlock this timeline.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-[#07100D]">
            <div className="flex justify-center bg-[#050B09]">
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                className="max-h-[58vh] w-auto object-contain"
              />
            </div>

            {/* Scrubber & Controls */}
            <div className="space-y-2.5 border-t border-white/10 bg-[#0A1310] p-3.5 text-white">
              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(progress * 1000)}
                aria-label="Timeline playback progress"
                onChange={(e) => {
                  const val = Number(e.target.value) / 1000;
                  setPlaying(false);
                  setProgress(val);
                  drawFrame(val);
                }}
                className="h-1.5 w-full cursor-pointer accent-[#D4F568]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (progress >= 1) setProgress(0);
                      setPlaying((p) => !p);
                    }}
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? "Pause" : progress >= 1 ? "Replay" : "Play"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setProgress(0);
                      setPlaying(true);
                    }}
                    aria-label="Restart animation"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="accent" onClick={downloadVideo} loading={exporting}>
                    <Download className="h-3.5 w-3.5" /> Download Video
                  </Button>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://wa.me/?text=${encodeURIComponent(shareText())}`}
                  >
                    <Button size="sm" variant="soft">
                      <Share2 className="h-3.5 w-3.5" /> WhatsApp
                    </Button>
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
