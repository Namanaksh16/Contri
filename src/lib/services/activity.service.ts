import "server-only";
import { newId, nowIso } from "@/lib/store";
import type { DbShape } from "@/types";

export function addActivity(
  db: DbShape,
  tripId: string,
  type: string,
  actorMemberId: string | null,
  text: string,
  emoji: string,
  createdAt?: string,
): void {
  db.activities.push({
    id: newId(),
    tripId,
    type,
    actorMemberId,
    text,
    emoji,
    createdAt: createdAt ?? nowIso(),
  });
}

export function notifyUsers(
  db: DbShape,
  userIds: (string | null | undefined)[],
  title: string,
  message: string,
  emoji: string,
  tripId: string | null,
): void {
  const unique = [...new Set(userIds.filter((x): x is string => Boolean(x)))];
  for (const userId of unique) {
    db.notifications.push({
      id: newId(),
      userId,
      tripId,
      title,
      message,
      emoji,
      isRead: false,
      createdAt: nowIso(),
    });
  }
}

export function tripUserIds(db: DbShape, tripId: string, exceptMemberId?: string): (string | null)[] {
  return db.members
    .filter((m) => m.tripId === tripId && m.status === "active" && m.id !== exceptMemberId)
    .map((m) => m.userId);
}
