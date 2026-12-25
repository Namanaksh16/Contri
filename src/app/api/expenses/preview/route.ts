import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { expenseInputSchema } from "@/lib/validations/schemas";
import { z } from "zod";
import { getTripAccess } from "@/lib/services/trip.service";
import { previewExpense } from "@/lib/services/expense.service";

const schema = expenseInputSchema.extend({ tripId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { tripId, ...rest } = schema.parse(await parseBody(req));
    const db = await readDbAsync(user.id);
    const { trip, member } = getTripAccess(db, tripId, user.id);
    const preview = previewExpense(db, trip, member, rest);
    return ok(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
