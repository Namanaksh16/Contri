import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { expenseInputSchema } from "@/lib/validations/schemas";
import { getTripAccess } from "@/lib/services/trip.service";
import { canEditExpense, deleteExpenseRecord, updateExpenseRecord } from "@/lib/services/expense.service";
import { listDisputes, listExpenseAudits } from "@/lib/services/expense-extras.service";
import type { DbShape } from "@/types";

type Ctx = { params: Promise<{ expenseId: string }> };

function loadExpense(db: DbShape, expenseId: string, userId: string) {
  const expense = db.expenses.find((e) => e.id === expenseId && !e.deletedAt);
  if (!expense) throw new ApiError("NOT_FOUND", "Expense not found.", 404);
  const { trip, member } = getTripAccess(db, expense.tripId, userId);
  if (expense.isPrivate && expense.personalMemberId !== member.id) {
    throw new ApiError("FORBIDDEN", "This is a private expense.", 403);
  }
  return { expense, trip, member };
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const db = await readDbAsync(user.id);
    const { expense, trip, member } = loadExpense(db, expenseId, user.id);
    const members = db.members.filter((m) => m.tripId === trip.id);
    const versions = db.activities
      .filter((a) => a.tripId === trip.id && (a.type === "expense_added" || a.type === "expense_updated" || a.type === "expense_deleted"))
      .slice(0, 20);
    return ok({
      expense,
      members,
      canEdit: canEditExpense(trip, member, expense),
      history: versions,
      audit: listExpenseAudits(db, expense.id),
      disputes: listDisputes(db, trip, member, expense),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    const input = expenseInputSchema.parse(await parseBody(req));
    const expense = await withDbAsync(user.id, (db) => {
      const loaded = loadExpense(db, expenseId, user.id);
      const dbUser = db.users.find((u) => u.id === user.id)!;
      return updateExpenseRecord(db, dbUser, loaded.trip, loaded.member, loaded.expense, input);
    });
    return ok(expense, "Expense updated. Balances recalculated.");
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { expenseId } = await ctx.params;
    await withDbAsync(user.id, (db) => {
      const loaded = loadExpense(db, expenseId, user.id);
      deleteExpenseRecord(db, loaded.trip, loaded.member, loaded.expense);
    });
    return ok({ deleted: true }, "Expense deleted. Balances recalculated.");
  } catch (err) {
    return handleApiError(err);
  }
}
