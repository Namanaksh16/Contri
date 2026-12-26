import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripAccess } from "@/lib/services/trip.service";
import { createDispute, listDisputes } from "@/lib/services/expense-extras.service";
import type { DbShape } from "@/types";

type Ctx = { params: Promise<{ expenseId: string }> };

const createSchema = z.object({
  kind: z.enum(["question", "correction"]).default("question"),
  message: z.string().trim().min(2, "Write a short note.").max(1000),
});

function load(db: DbShape, expenseId: string, userId: string) {
  const expense = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
  if (!expense) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
  const { trip, member } = getTripAccess(db, expense.tripId, userId);
  return { expense, trip, member };
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const db = await readDbAsync(user.id);
    const { expense, trip, member } = load(db, expenseId, user.id);
    const nameOf = (id: string) => db.members.find((m) => m.id === id)?.displayName ?? "Unknown";
    const disputes = listDisputes(db, trip, member, expense).map((d) => ({
      ...d,
      raisedByName: nameOf(d.raisedByMemberId),
      replies: d.replies.map((r) => ({ ...r, authorName: nameOf(r.authorMemberId) })),
    }));
    return ok({ disputes, canManage: member.role === "owner" || member.role === "admin" });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const input = createSchema.parse(await parseBody(req));
    const dispute = await withDbAsync(user.id, (db) => {
      const { expense, trip, member } = load(db, expenseId, user.id);
      return createDispute(db, trip, member, expense, input);
    });
    return ok(dispute, "Question added. Balances did not change.", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
