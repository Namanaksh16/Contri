import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getTripAccess } from "@/lib/services/trip.service";
import { withDbAsync } from "@/lib/store";
import { z } from "zod";

type Ctx = { params: Promise<{ expenseId: string }> };

const hideSchema = z.object({
  isHidden: z.boolean().optional(),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const body = hideSchema.parse(await parseBody(req).catch(() => ({})));

    const expense = await withDbAsync(user.id, (db) => {
      const target = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
      if (!target) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
      const { trip, member } = getTripAccess(db, target.tripId, user.id);
      if (member.role === "viewer") {
        throw new ApiError("FORBIDDEN", "Viewers cannot hide or unhide expenses.", 403);
      }
      if (target.isPrivate && target.personalMemberId !== member.id) {
        throw new ApiError("FORBIDDEN", "This is a private expense.", 403);
      }
      target.isHidden = body.isHidden ?? !Boolean(target.isHidden);
      target.updatedAt = new Date().toISOString();
      trip.updatedAt = target.updatedAt;
      return target;
    });

    return ok(
      expense,
      expense.isHidden
        ? "Expense hidden from calculations."
        : "Expense restored to calculations.",
    );
  } catch (err) {
    return handleApiError(err);
  }
}
