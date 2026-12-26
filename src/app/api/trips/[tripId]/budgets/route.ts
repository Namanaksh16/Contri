import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { budgetStatus } from "@/lib/calculations/budget-engine";
import { getTripAccess, tripExpenses } from "@/lib/services/trip.service";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { z } from "zod";

type Ctx = { params: Promise<{ tripId: string }> };

interface StoredBudgets {
  dailyMinor?: number;
  personalByMember?: Record<string, number>;
  categories?: Record<string, number>;
}

const updateSchema = z.object({
  dailyMinor: z.number().int().nonnegative().optional(),
  personalMinor: z.number().int().nonnegative().optional(),
  categories: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

function buildBudgetPayload(
  tripBudgetMinor: number,
  stored: StoredBudgets,
  expenses: ReturnType<typeof tripExpenses>,
  memberId: string,
) {
  const shared = expenses.filter((e) => !e.isPrivate && !e.isHidden);
  const today = new Date().toISOString().slice(0, 10);
  const todaySpent = shared.filter((e) => e.date.slice(0, 10) === today).reduce((s, e) => s + e.amountMinor, 0);
  const totalShared = shared.reduce((s, e) => s + e.amountMinor, 0);

  const myShareSpent = shared.reduce(
    (s, e) => s + e.splits.filter((sp) => sp.memberId === memberId).reduce((x, sp) => x + sp.amountMinor, 0),
    0,
  );
  const myPrivateSpent = expenses
    .filter((e) => e.isPrivate && !e.isHidden && e.personalMemberId === memberId)
    .reduce((s, e) => s + e.amountMinor, 0);

  const catTotals = new Map<string, number>();
  for (const e of shared) {
    catTotals.set(e.categoryName, (catTotals.get(e.categoryName) ?? 0) + e.amountMinor);
  }

  const dailyBudget = stored.dailyMinor ?? 0;
  const personalBudget = stored.personalByMember?.[memberId] ?? 0;
  const categoryBudgets = stored.categories ?? {};

  return {
    trip: budgetStatus(totalShared, tripBudgetMinor),
    daily: budgetStatus(todaySpent, dailyBudget),
    personal: budgetStatus(myShareSpent + myPrivateSpent, personalBudget),
    categories: Object.entries(categoryBudgets)
      .filter(([, limit]) => limit > 0)
      .map(([name, limit]) => ({
        name,
        ...budgetStatus(catTotals.get(name) ?? 0, limit),
      })),
    raw: {
      dailyMinor: dailyBudget,
      personalMinor: personalBudget,
      categories: categoryBudgets,
    },
  };
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    const { trip, member } = getTripAccess(db, tripId, user.id);
    const settings = trip.settings as unknown as { budgets?: StoredBudgets };
    const expenses = tripExpenses(db, tripId);
    return ok(buildBudgetPayload(trip.budgetMinor, settings.budgets ?? {}, expenses, member.id));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = updateSchema.parse(await parseBody(req));

    const result = await withDbAsync(user.id, (db) => {
      const { trip, member } = getTripAccess(db, tripId, user.id);
      const isManager = member.role === "owner" || member.role === "admin";
      if ((input.dailyMinor !== undefined || input.categories !== undefined) && !isManager) {
        throw new ApiError("FORBIDDEN", "Only trip owners and admins can edit group budgets.", 403);
      }

      const settings = trip.settings as unknown as { budgets?: StoredBudgets };
      const cur: StoredBudgets = {
        dailyMinor: settings.budgets?.dailyMinor ?? 0,
        personalByMember: { ...(settings.budgets?.personalByMember ?? {}) },
        categories: { ...(settings.budgets?.categories ?? {}) },
      };

      if (input.dailyMinor !== undefined) cur.dailyMinor = input.dailyMinor;
      if (input.categories !== undefined) cur.categories = input.categories;
      if (input.personalMinor !== undefined) {
        cur.personalByMember = { ...(cur.personalByMember ?? {}), [member.id]: input.personalMinor };
      }

      settings.budgets = cur;
      trip.updatedAt = new Date().toISOString();
      const expenses = tripExpenses(db, tripId);
      return buildBudgetPayload(trip.budgetMinor, cur, expenses, member.id);
    });

    return ok(result, "Budgets updated.");
  } catch (err) {
    return handleApiError(err);
  }
}

