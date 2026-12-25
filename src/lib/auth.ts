import "server-only";
import crypto from "node:crypto";
import { newId, nowIso, readDb, withDb } from "@/lib/store";
import type { DbShape, SessionRecord, UserRecord } from "@/types";

export const SESSION_COOKIE = "contri_session";
export const SESSION_DAYS = 30;
export const SESSION_TTL_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export function isSessionExpired(session: Pick<SessionRecord, "createdAt">, now: number = Date.now()): boolean {
  const created = Date.parse(session.createdAt);
  if (Number.isNaN(created)) return true;
  return now - created >= SESSION_TTL_MS;
}

/** Remove expired sessions from the db. Call inside a `withDb` mutation. */
export function pruneExpiredSessions(db: DbShape, now: number = Date.now()): number {
  const before = db.sessions.length;
  db.sessions = db.sessions.filter((s) => !isSessionExpired(s, now));
  return before - db.sessions.length;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function createSessionRecord(db: DbShape, userId: string): string {
  pruneExpiredSessions(db);
  const token = crypto.randomBytes(32).toString("hex");
  db.sessions.push({ token, userId, createdAt: nowIso() });
  return token;
}

export async function setSessionCookie(token: string): Promise<void> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const { cookies } = await import("next/headers");
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export function userFromToken(token: string | undefined, now: number = Date.now()): UserRecord | null {
  if (!token) return null;
  const db = readDb();
  const session = db.sessions.find((s) => s.token === token);
  if (!session) return null;
  if (isSessionExpired(session, now)) return null;
  return db.users.find((u) => u.id === session.userId) ?? null;
}

export async function getCurrentUser(): Promise<UserRecord | null> {
  const { isSupabaseEnabled } = await import("@/lib/supabase/config");
  if (isSupabaseEnabled()) {
    const { createSupabaseServerClient } = await import("@/lib/supabase/server");
    const { ensureSupabaseProfile } = await import("@/lib/supabase/db-adapter");
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    return ensureSupabaseProfile(user);
  }
  const { cookies } = await import("next/headers");
  const store = await cookies();
  return userFromToken(store.get(SESSION_COOKIE)?.value);
}

export async function requireUser(): Promise<UserRecord> {
  const user = await getCurrentUser();
  if (!user) {
    const { ApiError } = await import("@/lib/api");
    throw new ApiError("UNAUTHENTICATED", "Sign in to continue.", 401);
  }
  return user;
}

export function sanitizeUser(user: UserRecord) {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

export function createUserRecord(
  db: DbShape,
  input: { email: string; fullName: string; username: string; password?: string | null; isDemo?: boolean; favoriteEmoji?: string },
): UserRecord {
  const colors = ["#8B5CF6", "#FF8FD8", "#4B8BFF", "#FF647C", "#C6FF3D", "#22D3EE"];
  const user: UserRecord = {
    id: newId(),
    email: input.email.toLowerCase(),
    passwordHash: input.password ? hashPassword(input.password) : null,
    fullName: input.fullName.trim(),
    username: input.username.toLowerCase(),
    avatarColor: colors[db.users.length % colors.length],
    favoriteEmoji: input.favoriteEmoji ?? "🌴",
    defaultCurrency: "INR",
    bio: "",
    theme: "dark",
    xp: 0,
    isDemo: Boolean(input.isDemo),
    createdAt: nowIso(),
  };
  db.users.push(user);
  return user;
}

export function logoutByToken(token: string | undefined): void {
  if (!token) return;
  withDb((db) => {
    db.sessions = db.sessions.filter((s) => s.token !== token);
  });
}
