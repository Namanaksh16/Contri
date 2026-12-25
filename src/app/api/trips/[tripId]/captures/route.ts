import { ApiError, handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { uploadCaptureFile } from "@/lib/captures";
import { getTripCapturesContext, pruneExpiredCapturesForTrip, saveTripCaptures } from "@/lib/captures-store";
import { newId, nowIso } from "@/lib/store";
import type { QuickCaptureRecord } from "@/types";

type Ctx = { params: Promise<{ tripId: string }> };

const MAX_BYTES = 300 * 1024;
const UNDO_MS = 5000;
const EXPIRY_MS = 24 * 60 * 60 * 1000;

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);
    const active = await pruneExpiredCapturesForTrip(tripId, context.captures);
    const nowMs = Date.now();

    const unopened = active
      .filter(
        (c) =>
          c.senderMemberId !== context.memberId &&
          Date.parse(c.undoUntil) <= nowMs &&
          !c.viewedBy.includes(context.memberId),
      )
      .map((c) => ({
        id: c.id,
        senderMemberId: c.senderMemberId,
        caption: c.caption,
        createdAt: c.createdAt,
        expiresAt: c.expiresAt,
      }));

    const mine = active
      .filter((c) => c.senderMemberId === context.memberId)
      .map((c) => ({
        id: c.id,
        caption: c.caption,
        createdAt: c.createdAt,
        undoUntil: c.undoUntil,
        expiresAt: c.expiresAt,
        viewedBy: c.viewedBy,
      }));

    return ok({ unopened, mine });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const context = await getTripCapturesContext(tripId, user.id);

    const formData = await req.formData();
    const file = formData.get("file");
    const captionRaw = formData.get("caption");
    const caption = typeof captionRaw === "string" ? captionRaw.trim().slice(0, 120) : "";

    if (!(file instanceof File)) {
      throw new ApiError("INVALID_FILE", "Capture photo is required.", 422);
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      throw new ApiError("FILE_TOO_LARGE", "Capture must be under 300 KB.", 422);
    }
    if (!["image/jpeg", "image/webp", "image/png"].includes(file.type)) {
      throw new ApiError("INVALID_FILE", "Only JPEG, WebP, or PNG images are supported.", 422);
    }

    const id = newId();
    const ext = file.type === "image/webp" ? "webp" : file.type === "image/png" ? "png" : "jpg";
    const storagePath = `${tripId}/${id}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    await uploadCaptureFile(storagePath, buffer, file.type);

    const nowMs = Date.now();
    const record: QuickCaptureRecord = {
      id,
      tripId,
      senderMemberId: context.memberId,
      caption,
      storagePath,
      createdAt: nowIso(),
      undoUntil: new Date(nowMs + UNDO_MS).toISOString(),
      expiresAt: new Date(nowMs + EXPIRY_MS).toISOString(),
      viewedBy: [],
      notified: false,
    };

    const active = await pruneExpiredCapturesForTrip(tripId, context.captures);
    await saveTripCaptures(tripId, [...active, record]);

    return ok(
      {
        id: record.id,
        caption: record.caption,
        createdAt: record.createdAt,
        undoUntil: record.undoUntil,
        expiresAt: record.expiresAt,
        viewedBy: record.viewedBy,
      },
      "Quick Capture sent!",
      undefined,
      201,
    );
  } catch (err) {
    return handleApiError(err);
  }
}
