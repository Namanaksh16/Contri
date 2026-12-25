import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { expenseInputSchema, expenseListQuerySchema } from "@/lib/validations/schemas";
import { getTripAccess } from "@/lib/services/trip.service";
import { createExpenseRecord, findExpenseByIdempotencyKey } from "@/lib/services/expense.service";
import { tripUserIds } from "@/lib/services/activity.service";
import { sendPushToUsers } from "@/lib/push";
import { tripExpenses } from "@/lib/services/trip.service";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    const { member } = getTripAccess(db, tripId, user.id);
    const url = new URL(req.url);
    const q = expenseListQuerySchema.parse(Object.fromEntries(url.searchParams.entries()));

    let list = tripExpenses(db, tripId).filter((e) => !e.isPrivate || e.personalMemberId === member.id);
    if (q.search) {
      const s = q.search.toLowerCase();
      list = list.filter((e) => e.title.toLowerCase().includes(s) || e.notes.toLowerCase().includes(s) || e.categoryName.toLowerCase().includes(s));
    }
    if (q.category) list = list.filter((e) => e.categoryName === q.category);
    if (q.memberId) list = list.filter((e) => [...e.payers, ...e.splits].some((a) => a.memberId === q.memberId));
    if (q.from) list = list.filter((e) => e.date.slice(0, 10) >= q.from!);
    if (q.to) list = list.filter((e) => e.date.slice(0, 10) <= q.to!);
    if (q.minMinor !== undefined) list = list.filter((e) => e.amountMinor >= q.minMinor!);
    if (q.maxMinor !== undefined) list = list.filter((e) => e.amountMinor <= q.maxMinor!);
    if (q.onlyMine) list = list.filter((e) => [...e.payers, ...e.splits].some((a) => a.memberId === member.id) || e.createdByMemberId === member.id);

    list.sort((a, b) => {
      switch (q.sort) {
        case "oldest":
          return a.date.localeCompare(b.date);
        case "highest":
          return b.amountMinor - a.amountMinor;
        case "lowest":
          return a.amountMinor - b.amountMinor;
        default:
          return b.date.localeCompare(a.date);
      }
    });

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / q.limit));
    const pageItems = list.slice((q.page - 1) * q.limit, q.page * q.limit);
    return ok(pageItems, undefined, { page: q.page, limit: q.limit, total, totalPages });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = expenseInputSchema.parse(await parseBody(req));
    const result = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      const dbUser = db.users.find((u) => u.id === user.id)!;
      const existing = findExpenseByIdempotencyKey(db, tripId, input.idempotencyKey);
      const expense = createExpenseRecord(db, dbUser, trip, member, input);
      const duplicate = Boolean(existing);
      const recipientIds = !expense.isPrivate && !duplicate ? tripUserIds(db, tripId, member.id) : [];
      return { expense, duplicate, recipientIds, tripName: trip.name, actorName: member.displayName };
    });
    if (result.recipientIds.length > 0) {
      await sendPushToUsers(
        result.recipientIds,
        {
          title: `${result.expense.categoryEmoji} Damage Alert on ${result.tripName}!`,
          body: `${result.actorName} just logged "${result.expense.title}" — tap to see your share.`,
          url: `/trips/${tripId}?tab=expenses`,
        },
        "tripUpdates",
      ).catch(() => {});
    }
    return ok(result.expense, "Damage recorded successfully 💸", undefined, result.duplicate ? 200 : 201, {
      duplicate: result.duplicate,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
