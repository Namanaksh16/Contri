import { handleApiError, ok } from "@/lib/api";
import { getCurrentUser, sanitizeUser } from "@/lib/auth";
import { levelForXp } from "@/lib/constants/categories";

export async function GET() {
  try {
    const user = await getCurrentUser();
    return ok({ user: user ? sanitizeUser(user) : null, level: user ? levelForXp(user.xp) : null });
  } catch (err) {
    return handleApiError(err);
  }
}
