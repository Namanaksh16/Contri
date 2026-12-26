import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripAccess } from "@/lib/services/trip.service";
import { replyToDispute, resolveDispute } from "@/lib/services/expense-extras.service";
import type { DbShape } from "@/types";

type Ctx = { params: Promise<{ expenseId: string; disputeId: string }> };

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reply"), message: z.string().trim().min(1, "Write a reply.").max(1000) }),
  z.object({ action: z.literal("resolve"), resolution: z.string().trim().max(500).default("") }),
]);

function load(db: DbShape, expenseId: string, userId: string) {
  const expense = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
  if (!expense) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
  const { trip, member } = getTripAccess(db, expense.tripId, userId);
  return { expense, trip, member };
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId, disputeId } = await ctx.params;
    const input = schema.parse(await parseBody(req));
    const dispute = await withDbAsync(user.id, (db) => {
      const { expense, trip, member } = load(db, expenseId, user.id);
      return input.action === "reply"
        ? replyToDispute(db, trip, member, expense, disputeId, input.message)
        : resolveDispute(db, trip, member, expense, disputeId, input.resolution);
    });
    return ok(dispute, input.action === "reply" ? "Reply added." : "Question marked as resolved.");
  } catch (err) {
    return handleApiError(err);
  }
}
