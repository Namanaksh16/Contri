import { handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";
import { tripCreateSchema } from "@/lib/validations/schemas";
import { createTripRecord, getTripDetail, listTripSummaries } from "@/lib/services/trip.service";

export async function GET() {
  try {
    const user = await requireUser();
    const db = await readDbAsync(user.id);
    return ok(listTripSummaries(db, user.id));
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = tripCreateSchema.parse(await parseBody(req));
    const detail = await withDbAsync(user.id, (db) => {
      const dbUser = db.users.find((u) => u.id === user.id)!;
      const trip = createTripRecord(db, dbUser, input);
      return getTripDetail(db, trip.id, user.id);
    });
    return ok(detail, "Adventure unlocked!", undefined, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
