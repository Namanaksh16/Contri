import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getSignedCaptureUrl, isCaptureExpired, readLocalCaptureFile } from "@/lib/captures";
import { getTripCapturesContext, saveTripCaptures } from "@/lib/captures-store";

type Ctx = { params: Promise<{ tripId: string; captureId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, captureId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);

    const target = context.captures.find((c) => c.id === captureId);
    if (!target || isCaptureExpired(target)) {
      throw new ApiError("EXPIRED", "This Quick Capture has expired.", 410);
    }

    const isSender = target.senderMemberId === context.memberId;
    if (!isSender) {
      if (Date.parse(target.undoUntil) > Date.now()) {
        throw new ApiError("PENDING", "Capture is not ready yet.", 409);
      }
      if (target.viewedBy.includes(context.memberId)) {
        throw new ApiError("ALREADY_VIEWED", "You already viewed this Quick Capture.", 410);
      }
      target.viewedBy = [...target.viewedBy, context.memberId];
      await saveTripCaptures(tripId, context.captures);
    }

    const url = await getSignedCaptureUrl(tripId, captureId, target.storagePath);
    return ok({
      id: target.id,
      url,
      caption: target.caption,
      senderMemberId: target.senderMemberId,
      createdAt: target.createdAt,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, captureId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);
    const target = context.captures.find((c) => c.id === captureId);
    if (!target || isCaptureExpired(target)) {
      return new Response("Expired", { status: 410 });
    }
    const buf = readLocalCaptureFile(target.storagePath);
    if (!buf) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
