import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { isCaptureExpired } from "@/lib/captures";
import { getTripCapturesContext, saveTripCaptures } from "@/lib/captures-store";
import { saveInAppNotifications, sendPushToUsers } from "@/lib/push";

type Ctx = { params: Promise<{ tripId: string; captureId: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId, captureId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);

    const target = context.captures.find((c) => c.id === captureId);
    if (!target || isCaptureExpired(target)) {
      throw new ApiError("NOT_FOUND", "Capture not found.", 404);
    }
    if (target.senderMemberId !== context.memberId) {
      throw new ApiError("FORBIDDEN", "Only the sender can trigger capture notification.", 403);
    }
    if (Date.parse(target.undoUntil) > Date.now()) {
      return ok({ notified: false, reason: "Undo window active" });
    }
    if (target.notified) {
      return ok({ notified: true, already: true });
    }

    target.notified = true;
    await saveTripCaptures(tripId, context.captures);

    if (context.activeRecipientIds.length > 0) {
      const title = `📸 New Quick Capture in ${context.tripName}`;
      const body = `${context.memberName} snapped a view-once photo — open Trip Chat before it's gone!`;
      await Promise.all([
        sendPushToUsers(context.activeRecipientIds, { title, body, url: `/trips/${tripId}?tab=chat` }, "tripUpdates"),
        saveInAppNotifications(context.activeRecipientIds, { title, message: body, emoji: "📸", tripId }),
      ]).catch(() => {});
    }

    return ok({ notified: true });
  } catch (err) {
    return handleApiError(err);
  }
}
