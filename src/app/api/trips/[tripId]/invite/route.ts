import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { signInviteToken } from "@/lib/invite";
import { getTripAccess } from "@/lib/services/trip.service";
import { readDbAsync } from "@/lib/store";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    getTripAccess(db, tripId, user.id);

    const token = signInviteToken(tripId);
    const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const isLocalHost = Boolean(forwardedHost && (forwardedHost.startsWith("localhost") || forwardedHost.startsWith("127.0.0.1")));
    const forwardedProto = req.headers.get("x-forwarded-proto") || (isLocalHost ? "http" : "https");
    const origin = forwardedHost
      ? `${forwardedProto}://${forwardedHost}`
      : (process.env.NEXT_PUBLIC_SITE_URL?.trim() || new URL(req.url).origin);
    const url = `${origin.replace(/\/$/, "")}/trips/${tripId}/join?token=${token}`;
    return ok({ token, url });
  } catch (err) {
    return handleApiError(err);
  }
}
