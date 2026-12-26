import { apiPost } from "@/lib/client/api";
import { clearFetchCache } from "@/hooks/useApi";

const QUEUE_KEY = "contri-offline-expenses";
const LAST_SYNCED_KEY = "contri-last-synced";

export interface QueuedOfflineExpense {
  id: string;
  tripId: string;
  title: string;
  body: Record<string, unknown>;
  queuedAt: string;
}

export function getOfflineExpenses(): QueuedOfflineExpense[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineExpenses(items: QueuedOfflineExpense[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent("contri-offline-queue-change"));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineExpense(item: Omit<QueuedOfflineExpense, "id" | "queuedAt">): QueuedOfflineExpense {
  const next: QueuedOfflineExpense = {
    ...item,
    id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `offline_${Date.now()}`,
    queuedAt: new Date().toISOString(),
  };
  const current = getOfflineExpenses();
  saveOfflineExpenses([...current, next]);
  return next;
}

export function getLastSyncedAt(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(LAST_SYNCED_KEY);
  } catch {
    return null;
  }
}

export function markSyncedNow() {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LAST_SYNCED_KEY, new Date().toISOString());
    window.dispatchEvent(new CustomEvent("contri-offline-queue-change"));
  } catch {
    // Ignore storage errors
  }
}

export async function flushOfflineExpenses(): Promise<{ synced: number; remaining: number }> {
  const queue = getOfflineExpenses();
  if (queue.length === 0) {
    return { synced: 0, remaining: 0 };
  }
  const remaining: QueuedOfflineExpense[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await apiPost(`/api/trips/${item.tripId}/expenses`, item.body);
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  saveOfflineExpenses(remaining);
  if (synced > 0) {
    markSyncedNow();
    clearFetchCache("/api/trips");
    clearFetchCache("/api/dashboard");
  }
  return { synced, remaining: remaining.length };
}

