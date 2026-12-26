import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DbShape } from "@/types";

const DB_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DB_DIR, "db.json");

const globalStore = globalThis as unknown as { __contriDb?: DbShape };

export function emptyDb(): DbShape {
  return {
    users: [],
    sessions: [],
    trips: [],
    members: [],
    expenses: [],
    settlements: [],
    activities: [],
    games: [],
    achievements: [],
    notifications: [],
    reminders: [],
    xpEvents: [],
    messages: [],
    pushSubscriptions: [],
    pushPreferences: {},
    expenseAudits: [],
    expenseDisputes: [],
  };
}

function load(): DbShape {
  if (globalStore.__contriDb) return globalStore.__contriDb;
  let db: DbShape;
  try {
    db = { ...emptyDb(), ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) };
  } catch {
    db = emptyDb();
  }
  globalStore.__contriDb = db;
  return db;
}

function save(db: DbShape): void {
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(DB_DIR, { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(db), "utf8");
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* temp file may not exist */
    }
    console.error("Failed to persist local data store", err);
    // Rethrow so `withDb` rolls back the in-memory state and the request fails.
    throw err instanceof Error ? err : new Error("Failed to persist local data store");
  }
}

/** Read-only access. Do not mutate the returned object outside `withDb`. */
export function readDb(): DbShape {
  return load();
}

/** Run a mutation inside an in-process transaction and persist the result. */
export function withDb<T>(fn: (db: DbShape) => T): T {
  const db = load();
  const snapshot = JSON.stringify(db);
  try {
    const result = fn(db);
    save(db);
    return result;
  } catch (err) {
    // Roll back the in-memory state on any error.
    const restored = JSON.parse(snapshot) as DbShape;
    Object.assign(db, restored);
    throw err;
  }
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export async function readDbAsync(userId: string): Promise<DbShape> {
  const { isSupabaseEnabled } = await import("@/lib/supabase/config");
  if (!isSupabaseEnabled()) return readDb();
  const { loadSupabaseDb } = await import("@/lib/supabase/db-adapter");
  return loadSupabaseDb(userId);
}

export async function withDbAsync<T>(userId: string, fn: (db: DbShape) => T): Promise<T> {
  const { isSupabaseEnabled } = await import("@/lib/supabase/config");
  if (!isSupabaseEnabled()) return withDb(fn);
  const { loadSupabaseDb, persistSupabaseDiff } = await import("@/lib/supabase/db-adapter");
  const before = await loadSupabaseDb(userId);
  const after = JSON.parse(JSON.stringify(before)) as DbShape;
  const result = fn(after);
  await persistSupabaseDiff(before, after);
  return result;
}
