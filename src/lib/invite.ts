import "server-only";
import crypto from "node:crypto";

function getInviteSecret(): string {
  return (
    process.env.CONTRI_INVITE_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "contri-local-invite-secret"
  );
}

export function signInviteToken(tripId: string): string {
  return crypto.createHmac("sha256", getInviteSecret()).update(`trip:${tripId}`).digest("hex").slice(0, 24);
}

export function verifyInviteToken(tripId: string, token: string): boolean {
  if (!token || typeof token !== "string") return false;
  const expected = signInviteToken(tripId);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
