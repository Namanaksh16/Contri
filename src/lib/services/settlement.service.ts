import "server-only";
import { ApiError } from "@/lib/api";
import { newId, nowIso } from "@/lib/store";
import { formatMoney } from "@/lib/calculations/money";
import { computeBalances } from "@/lib/calculations/balance-engine";
import type { DbShape, SettlementRecord, TripMemberRecord, TripRecord, UserRecord } from "@/types";
import type { PaymentMethod } from "@/types";
import { addActivity, notifyUsers, tripUserIds } from "./activity.service";
import { awardXp, refreshAchievements } from "./achievement.service";

function tripBalances(db: DbShape, tripId: string) {
  const members = db.members.filter((m) => m.tripId === tripId);
  const expenses = db.expenses.filter((e) => e.tripId === tripId && !e.deletedAt);
  const settlements = db.settlements.filter((s) => s.tripId === tripId);
  return { members, expenses, settlements, summary: computeBalances(members.map((m) => m.id), expenses, settlements) };
}

export function recordSettlement(
  db: DbShape,
  trip: TripRecord,
  actor: TripMemberRecord,
  input: { fromMemberId: string; toMemberId: string; amountMinor: number; method: PaymentMethod; reference?: string; notes?: string; idempotencyKey?: string },
): SettlementRecord {
  if (actor.role === "viewer") throw new ApiError("FORBIDDEN", "Viewers cannot record payments.", 403);
  const { members } = tripBalances(db, trip.id);
  const from = members.find((m) => m.id === input.fromMemberId && m.status === "active");
  const to = members.find((m) => m.id === input.toMemberId && m.status === "active");
  if (!from || !to) throw new ApiError("INVALID_MEMBER", "Sender and receiver must be active members of this trip.", 422);
  if (from.id === to.id) throw new ApiError("INVALID_SETTLEMENT", "A member cannot pay themselves.", 422);
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ApiError("INVALID_AMOUNT", "Payment amount must be more than zero.", 422);
  }

  const isManager = actor.role === "owner" || actor.role === "admin";
  if (!isManager && actor.id !== from.id) {
    throw new ApiError("FORBIDDEN", "You can only record payments from your own member profile.", 403);
  }

  if (input.idempotencyKey) {
    const existing = db.settlements.find((s) => s.tripId === trip.id && s.idempotencyKey === input.idempotencyKey);
    if (existing) return existing;
  }

  const now = nowIso();
  const settlement: SettlementRecord = {
    id: newId(),
    tripId: trip.id,
    fromMemberId: from.id,
    toMemberId: to.id,
    amountMinor: input.amountMinor,
    currency: trip.baseCurrency,
    method: input.method,
    reference: input.reference ?? "",
    status: "pending",
    recordedByMemberId: actor.id,
    confirmedAt: null,
    rejectedAt: null,
    createdAt: now,
    idempotencyKey: input.idempotencyKey,
  };
  db.settlements.push(settlement);
  trip.updatedAt = now;

  addActivity(
    db,
    trip.id,
    "payment_recorded",
    actor.id,
    `recorded a payment of ${formatMoney(settlement.amountMinor, trip.baseCurrency)} from ${from.displayName} to ${to.displayName} (awaiting confirmation)`,
    "🧾",
  );
  if (to.userId) {
    notifyUsers(
      db,
      [to.userId],
      "Payment confirmation needed",
      `${from.displayName} recorded ${formatMoney(settlement.amountMinor, trip.baseCurrency)} to you. Confirm it when you receive it.`,
      "✅",
      trip.id,
    );
  }
  return settlement;
}

export function confirmSettlement(
  db: DbShape,
  trip: TripRecord,
  actor: TripMemberRecord,
  settlement: SettlementRecord,
): SettlementRecord {
  if (settlement.status !== "pending") throw new ApiError("INVALID_STATE", "This payment is not waiting for confirmation.", 409);
  const receiver = db.members.find((m) => m.id === settlement.toMemberId);
  const sender = db.members.find((m) => m.id === settlement.fromMemberId);
  if (!receiver || !sender) throw new ApiError("NOT_FOUND", "Payment members not found.", 404);
  const isManager = actor.role === "owner" || actor.role === "admin";
  const receiverRegistered = Boolean(receiver.userId);
  const allowed = actor.id === receiver.id || (!receiverRegistered && isManager);
  if (!allowed) {
    throw new ApiError("FORBIDDEN", "Only the receiver can confirm this payment.", 403);
  }
  settlement.status = "confirmed";
  settlement.confirmedAt = nowIso();
  trip.updatedAt = settlement.confirmedAt;

  addActivity(
    db,
    trip.id,
    "payment_confirmed",
    actor.id,
    `confirmed a payment of ${formatMoney(settlement.amountMinor, trip.baseCurrency)} from ${sender.displayName} to ${receiver.displayName}`,
    "✅",
  );
  if (sender.userId) notifyUsers(db, [sender.userId], "Payment confirmed", `Your payment of ${formatMoney(settlement.amountMinor, trip.baseCurrency)} was confirmed. One less awkward conversation!`, "🎉", trip.id);

  if (receiver.userId) {
    awardXp(db, receiver.userId, `settle-confirm:${settlement.id}`, 15);
  }
  if (sender.userId) {
    awardXp(db, sender.userId, `settle-send:${settlement.id}`, 15);
  }

  // Check if the whole trip is now settled.
  const { summary } = tripBalances(db, trip.id);
  const allSettled = summary.balances.every((b) => b.netMinor === 0) && summary.totalExpensesMinor > 0;
  if (allSettled) {
    addActivity(db, trip.id, "trip_settled", actor.id, "Everyone is settled up! 🎉", "🎉");
    notifyUsers(db, tripUserIds(db, trip.id), "All settled", `${trip.name} is fully settled. Zero debts. Maximum vibes.`, "🎉", trip.id);
    if (trip.status !== "settled") trip.status = "settled";
  }

  for (const uid of [receiver.userId, sender.userId]) {
    if (uid) {
      if (uid === receiver.userId) refreshAchievements(db, uid);
      else refreshAchievements(db, uid);
    }
  }
  return settlement;
}

export function rejectSettlement(
  db: DbShape,
  trip: TripRecord,
  actor: TripMemberRecord,
  settlement: SettlementRecord,
  reason: string,
): SettlementRecord {
  if (settlement.status !== "pending") throw new ApiError("INVALID_STATE", "This payment is not waiting for confirmation.", 409);
  const receiver = db.members.find((m) => m.id === settlement.toMemberId);
  const sender = db.members.find((m) => m.id === settlement.fromMemberId);
  const isManager = actor.role === "owner" || actor.role === "admin";
  if (!receiver || !sender) throw new ApiError("NOT_FOUND", "Payment members not found.", 404);
  if (!(actor.id === receiver.id || (!receiver.userId && isManager))) {
    throw new ApiError("FORBIDDEN", "Only the receiver can reject this payment.", 403);
  }
  settlement.status = "rejected";
  settlement.rejectedAt = nowIso();
  trialAddRejection(db, trip.id, actor, sender, receiver, settlement, reason);
  if (sender.userId) {
    notifyUsers(db, [sender.userId], "Payment rejected", `Your payment of ${formatMoney(settlement.amountMinor, trip.baseCurrency)} was not confirmed.${reason ? ` Reason: ${reason}` : ""}`, "⚠️", trip.id);
  }
  trip.updatedAt = nowIso();
  return settlement;
}

function trialAddRejection(
  db: DbShape,
  tripId: string,
  actor: TripMemberRecord,
  sender: TripMemberRecord,
  receiver: TripMemberRecord,
  settlement: SettlementRecord,
  reason: string,
): void {
  addActivity(
    db,
    tripId,
    "payment_rejected",
    actor.id,
    `rejected a payment of ${formatMoney(settlement.amountMinor, settlement.currency)} from ${sender.displayName} to ${receiver.displayName}${reason ? `: ${reason}` : ""}`,
    "⚠️",
  );
}

export function cancelSettlement(
  db: DbShape,
  trip: TripRecord,
  actor: TripMemberRecord,
  settlement: SettlementRecord,
): SettlementRecord {
  if (settlement.status !== "pending") throw new ApiError("INVALID_STATE", "Only pending payments can be cancelled.", 409);
  const isManager = actor.role === "owner" || actor.role === "admin";
  if (!isManager && actor.id !== settlement.fromMemberId) {
    throw new ApiError("FORBIDDEN", "Only the sender or a trip manager can cancel this payment.", 403);
  }
  settlement.status = "cancelled";
  const sender = db.members.find((m) => m.id === settlement.fromMemberId);
  addActivity(db, trip.id, "payment_cancelled", actor.id, `cancelled a pending payment of ${formatMoney(settlement.amountMinor, settlement.currency)}`, "🚫");
  trip.updatedAt = nowIso();
  if (sender?.userId) notifyUsers(db, [sender.userId], "Payment cancelled", "A pending payment was cancelled.", "🚫", trip.id);
  return settlement;
}

export function settlementForUser(db: DbShape, settlementId: string, user: UserRecord) {
  const settlement = db.settlements.find((s) => s.id === settlementId);
  if (!settlement) throw new ApiError("NOT_FOUND", "Payment not found.", 404);
  const trip = db.trips.find((t) => t.id === settlement.tripId);
  if (!trip) throw new ApiError("NOT_FOUND", "Trip not found.", 404);
  const member = db.members.find((m) => m.tripId === trip.id && m.userId === user.id && m.status === "active");
  if (!member) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
  return { settlement, trip, member };
}
