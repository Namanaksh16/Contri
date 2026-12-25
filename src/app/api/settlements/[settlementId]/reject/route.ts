import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { withDbAsync } from "@/lib/store";
import { settlementForUser, rejectSettlement } from "@/lib/services/settlement.service";
import { z } from "zod";

type Ctx = { params: Promise<{ settlementId: string }> };
const schema = z.object({ reason: z.string().max(200).optional().default("") });

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { settlementId } = await ctx.params;
    const input = schema.parse(await parseBody(req).catch(() => ({})));
    const settlement = await withDbAsync(user.id, (db) => {
      const { settlement: record, trip, member } = settlementForUser(db, settlementId, user);
      return rejectSettlement(db, trip, member, record, input.reason ?? "");
    });
    return ok(settlement, "Payment rejected.");
  } catch (err) {
    return handleApiError(err);
  }
}
