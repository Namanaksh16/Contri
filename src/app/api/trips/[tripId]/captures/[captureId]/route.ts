import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deleteCaptureFile } from "@/lib/captures";
import { getTripCapturesContext, saveTripCaptures } from "@/lib/captures-store";

type Ctx = { params: Promise<{ tripId: string; captureId: string }> };

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, captureId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);

    const target = context.captures.find((c) => c.id === captureId);
    if (!target) throw new ApiError("NOT_FOUND", "Capture not found.", 404);
    if (target.senderMemberId !== context.memberId) {
      throw new ApiError("FORBIDDEN", "Only the sender can delete this capture.", 403);
    }

    await deleteCaptureFile(target.storagePath);
    const remaining = context.captures.filter((c) => c.id !== captureId);
    await saveTripCaptures(tripId, remaining);

    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
