import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripAccess } from "@/lib/services/trip.service";
import { suggestPayerForExpense } from "@/lib/services/expense-extras.service";

type Ctx = { params: Promise<{ tripId: string }> };

const schema = z.object({
  amountMinor: z.number().int().positive("Enter an amount more than zero."),
  participantIds: z.array(z.string().min(1)).min(1, "Pick at least one participant."),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = schema.parse(await parseBody(req));
    const db = await readDbAsync(user.id);
    const { trip } = getTripAccess(db, tripId, user.id);
    const suggestion = suggestPayerForExpense(db, trip, input);
    return ok(suggestion);
  } catch (err) {
    return handleApiError(err);
  }
}
