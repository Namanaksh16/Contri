import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripDetail } from "@/lib/services/trip.service";
import { answerTripQuestion } from "@/lib/ask-contri";

type Ctx = { params: Promise<{ tripId: string }> };

const schema = z.object({
  question: z.string().trim().min(2, "Type a question.").max(300),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const input = schema.parse(await parseBody(req));
    const detail = getTripDetail(await readDbAsync(user.id), tripId, user.id);
    return ok(answerTripQuestion(input.question, detail));
  } catch (err) {
    return handleApiError(err);
  }
}
