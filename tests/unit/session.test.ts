import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  SESSION_DAYS,
  SESSION_TTL_MS,
  createSessionRecord,
  isSessionExpired,
  pruneExpiredSessions,
  userFromToken,
} from "@/lib/auth";
import { emptyDb } from "@/lib/store";
import type { DbShape, UserRecord } from "@/types";

const g = globalThis as unknown as { __contriDb?: DbShape };
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-25T12:00:00.000Z");

function userFixture(): UserRecord {
  return {
    id: "u1",
    email: "aryan@example.com",
    passwordHash: null,
    fullName: "Aryan",
    username: "aryan",
    avatarColor: "#8B5CF6",
    favoriteEmoji: "🌴",
    defaultCurrency: "INR",
    bio: "",
    theme: "dark",
    xp: 0,
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

beforeEach(() => {
  const db = emptyDb();
  db.users.push(userFixture());
  g.__contriDb = db;
});

afterAll(() => {
  delete g.__contriDb;
});

describe("server-side session expiration", () => {
  it("accepts a valid session inside the 30 day window", () => {
    g.__contriDb!.sessions.push({ token: "fresh", userId: "u1", createdAt: new Date(NOW - 1 * DAY_MS).toISOString() });
    expect(userFromToken("fresh", NOW)?.id).toBe("u1");
    expect(SESSION_DAYS).toBe(30);
  });

  it("rejects a session older than SESSION_DAYS even if the token exists", () => {
    const expiredAt = NOW - (SESSION_DAYS * DAY_MS + 1000);
    g.__contriDb!.sessions.push({ token: "stale", userId: "u1", createdAt: new Date(expiredAt).toISOString() });
    expect(userFromToken("stale", NOW)).toBeNull();
  });

  it("treats the exact expiry boundary and bad dates as expired", () => {
    expect(isSessionExpired({ createdAt: new Date(NOW - SESSION_TTL_MS).toISOString() }, NOW)).toBe(true);
    expect(isSessionExpired({ createdAt: new Date(NOW - SESSION_TTL_MS + 1).toISOString() }, NOW)).toBe(false);
    expect(isSessionExpired({ createdAt: "not-a-date" }, NOW)).toBe(true);
  });

  it("returns null for unknown or missing tokens", () => {
    expect(userFromToken(undefined, NOW)).toBeNull();
    expect(userFromToken("nope", NOW)).toBeNull();
  });

  it("prunes only expired sessions", () => {
    g.__contriDb!.sessions.push(
      { token: "old", userId: "u1", createdAt: new Date(NOW - (SESSION_DAYS + 1) * DAY_MS).toISOString() },
      { token: "new", userId: "u1", createdAt: new Date(NOW - DAY_MS).toISOString() },
    );
    const removed = pruneExpiredSessions(g.__contriDb!, NOW);
    expect(removed).toBe(1);
    expect(g.__contriDb!.sessions.map((s) => s.token)).toEqual(["new"]);
  });

  it("createSessionRecord prunes expired sessions before adding the new one", () => {
    g.__contriDb!.sessions.push({
      token: "old",
      userId: "u1",
      createdAt: new Date(Date.now() - (SESSION_DAYS + 2) * DAY_MS).toISOString(),
    });
    const token = createSessionRecord(g.__contriDb!, "u1");
    const tokens = g.__contriDb!.sessions.map((s) => s.token);
    expect(tokens).toContain(token);
    expect(tokens).not.toContain("old");
  });
});
