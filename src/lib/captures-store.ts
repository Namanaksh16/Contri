import "server-only";
import { ApiError } from "@/lib/api";
import { deleteCaptureFile, isCaptureExpired } from "@/lib/captures";
import { getTripAccess } from "@/lib/services/trip.service";
import { readDb, withDb } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/config";
import type { QuickCaptureRecord } from "@/types";

export async function getTripCapturesContext(tripId: string, userId: string): Promise<{
  memberId: string;
  memberName: string;
  tripName: string;
  captures: QuickCaptureRecord[];
  activeRecipientIds: string[];
}> {
  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const [{ data: member }, { data: tripRow }, { data: allMembers }] = await Promise.all([
      admin
        .from("trip_members")
        .select("id, display_name")
        .eq("trip_id", tripId)
        .eq("user_id", userId)
        .eq("membership_status", "active")
        .maybeSingle(),
      admin.from("trips").select("name, settings").eq("id", tripId).maybeSingle(),
      admin
        .from("trip_members")
        .select("id, user_id")
        .eq("trip_id", tripId)
        .eq("membership_status", "active"),
    ]);
    if (!member) throw new ApiError("FORBIDDEN", "Only active trip members can access captures.", 403);
    if (!tripRow) throw new ApiError("NOT_FOUND", "Trip not found.", 404);

    const settings = (tripRow.settings as Record<string, unknown> | null) ?? {};
    const captures = Array.isArray(settings.quickCaptures)
      ? (settings.quickCaptures as QuickCaptureRecord[])
      : [];

    return {
      memberId: String(member.id),
      memberName: String(member.display_name),
      tripName: String(tripRow.name),
      captures,
      activeRecipientIds: (allMembers ?? [])
        .filter((m) => String(m.id) !== String(member.id) && m.user_id)
        .map((m) => String(m.user_id)),
    };
  }

  const db = readDb();
  const { trip, member } = getTripAccess(db, tripId, userId);
  const settings = trip.settings as unknown as Record<string, unknown>;
  const captures = Array.isArray(settings.quickCaptures)
    ? (settings.quickCaptures as QuickCaptureRecord[])
    : [];
  const activeRecipientIds = db.members
    .filter((m) => m.tripId === tripId && m.status === "active" && m.id !== member.id && m.userId)
    .map((m) => String(m.userId));

  return {
    memberId: member.id,
    memberName: member.displayName,
    tripName: trip.name,
    captures,
    activeRecipientIds,
  };
}

export async function saveTripCaptures(tripId: string, captures: QuickCaptureRecord[]): Promise<void> {
  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const { data: tripRow } = await admin.from("trips").select("settings").eq("id", tripId).single();
    const settings = { ...((tripRow?.settings as Record<string, unknown> | null) ?? {}), quickCaptures: captures };
    const { error } = await admin.from("trips").update({ settings }).eq("id", tripId);
    if (error) throw new Error(error.message);
    return;
  }

  withDb((db) => {
    const trip = db.trips.find((t) => t.id === tripId);
    if (!trip) return;
    const settings = trip.settings as unknown as Record<string, unknown>;
    settings.quickCaptures = captures;
  });
}

export async function pruneExpiredCapturesForTrip(tripId: string, captures: QuickCaptureRecord[]): Promise<QuickCaptureRecord[]> {
  const nowMs = Date.now();
  const expired = captures.filter((c) => isCaptureExpired(c, nowMs));
  if (expired.length === 0) return captures;

  await Promise.all(expired.map((c) => deleteCaptureFile(c.storagePath)));
  const remaining = captures.filter((c) => !isCaptureExpired(c, nowMs));
  await saveTripCaptures(tripId, remaining);
  return remaining;
}

export async function purgeAllExpiredCaptures(): Promise<number> {
  const nowMs = Date.now();
  let deletedCount = 0;

  if (isSupabaseEnabled()) {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const { data: tripRows } = await admin.from("trips").select("id, settings");
    for (const row of tripRows ?? []) {
      const settings = (row.settings as Record<string, unknown> | null) ?? {};
      const list = Array.isArray(settings.quickCaptures) ? (settings.quickCaptures as QuickCaptureRecord[]) : [];
      const expired = list.filter((c) => isCaptureExpired(c, nowMs));
      if (expired.length > 0) {
        await Promise.all(expired.map((c) => deleteCaptureFile(c.storagePath)));
        const remaining = list.filter((c) => !isCaptureExpired(c, nowMs));
        await admin.from("trips").update({ settings: { ...settings, quickCaptures: remaining } }).eq("id", row.id);
        deletedCount += expired.length;
      }
    }
    return deletedCount;
  }

  const db = readDb();
  for (const trip of db.trips) {
    const settings = trip.settings as unknown as Record<string, unknown>;
    const list = Array.isArray(settings.quickCaptures) ? (settings.quickCaptures as QuickCaptureRecord[]) : [];
    const expired = list.filter((c) => isCaptureExpired(c, nowMs));
    if (expired.length > 0) {
      await Promise.all(expired.map((c) => deleteCaptureFile(c.storagePath)));
      const remaining = list.filter((c) => !isCaptureExpired(c, nowMs));
      withDb((d) => {
        const t = d.trips.find((x) => x.id === trip.id);
        if (t) (t.settings as unknown as Record<string, unknown>).quickCaptures = remaining;
      });
      deletedCount += expired.length;
    }
  }
  return deletedCount;
}
