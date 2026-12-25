import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { getTripDetail } from "@/lib/services/trip.service";
import { buildWrapped } from "@/lib/wrapped";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const detail = getTripDetail(await readDbAsync(user.id), tripId, user.id);
    const url = new URL(req.url);
    const memberId = url.searchParams.get("memberId") ?? detail.currentMemberId;
    const isMember = detail.members.some((m) => m.id === memberId);
    const wrapped = buildWrapped(detail, isMember ? memberId : detail.currentMemberId);
    return ok(wrapped);
  } catch (err) {
    return handleApiError(err);
  }
}
