import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DbShape, UserRecord } from "@/types";

// Simulate a failing disk without touching the real data/db.json file.
const fsControl = vi.hoisted(() => ({ failWrites: false }));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    default: {
      ...actual,
      mkdirSync: vi.fn(),
      writeFileSync: vi.fn(() => {
        if (fsControl.failWrites) throw new Error("disk full");
      }),
      renameSync: vi.fn(() => {
        if (fsControl.failWrites) throw new Error("disk full");
      }),
      unlinkSync: vi.fn(),
    },
  };
});

import { emptyDb, readDb, withDb } from "@/lib/store";

const g = globalThis as unknown as { __contriDb?: DbShape };

const user = (id: string): UserRecord => ({
  id,
  email: `${id}@example.com`,
  passwordHash: null,
  fullName: "Test User",
  username: `user_${id}`,
  avatarColor: "#8B5CF6",
  favoriteEmoji: "🌴",
  defaultCurrency: "INR",
  bio: "",
  theme: "dark",
  xp: 0,
  isDemo: true,
  createdAt: "2026-12-25T10:00:00.000Z",
});

beforeEach(() => {
  g.__contriDb = emptyDb();
  fsControl.failWrites = false;
});

afterAll(() => {
  delete g.__contriDb;
});

describe("local JSON store persistence", () => {
  it("keeps changes when the write succeeds", () => {
    const count = withDb((db) => {
      db.users.push(user("u1"));
      return db.users.length;
    });
    expect(count).toBe(1);
    expect(readDb().users).toHaveLength(1);
    expect(readDb().users[0].id).toBe("u1");
  });

  it("throws and rolls back the in-memory state when the write fails", () => {
    withDb((db) => {
      db.users.push(user("existing"));
    });

    fsControl.failWrites = true;
    expect(() =>
      withDb((db) => {
        db.users.push(user("ghost"));
        db.trips.push({ id: "t-ghost" } as never);
        return "should not return";
      }),
    ).toThrow("disk full");

    // withDb must not report success: every change was rolled back.
    const db = readDb();
    expect(db.users.map((u) => u.id)).toEqual(["existing"]);
    expect(db.trips).toEqual([]);
  });

  it("rolls back earlier changes in a failing transaction but keeps committed data", () => {
    withDb((db) => {
      db.users.push(user("committed"));
    });

    fsControl.failWrites = true;
    expect(() =>
      withDb((db) => {
        db.users[0].xp = 999;
        db.users.push(user("uncommitted"));
      }),
    ).toThrow();

    const [first] = readDb().users;
    expect(first.id).toBe("committed");
    expect(first.xp).toBe(0);
    expect(readDb().users).toHaveLength(1);
  });
});
