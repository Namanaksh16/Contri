import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { z } from "zod";
import { getTripAccess } from "@/lib/services/trip.service";
import { parseQuickContri } from "@/lib/quick-contri/parser";

const schema = z.object({ tripId: z.string().min(1), text: z.string().trim().min(2).max(300) });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = schema.parse(await parseBody(req));
    const db = await readDbAsync(user.id);
    const { trip, member } = getTripAccess(db, input.tripId, user.id);
    if (member.role === "viewer") throw new ApiError("FORBIDDEN", "Viewers cannot add expenses.", 403);
    const members = db.members.filter((m) => m.tripId === trip.id && m.status === "active");
    const preview = parseQuickContri(
      input.text,
      members.map((m) => ({ id: m.id, name: m.displayName })),
      member.id,
      members.map((m) => m.id),
    );
    return ok(preview);
  } catch (err) {
    return handleApiError(err);
  }
}
