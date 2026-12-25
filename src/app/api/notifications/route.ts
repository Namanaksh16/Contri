import { handleApiError, ok } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { readDbAsync, withDbAsync } from "@/lib/store";

export async function GET() {
  try {
    const user = await requireUser();
    const db = await readDbAsync(user.id);
    const list = db.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100);
    return ok({ notifications: list, unread: list.filter((n) => !n.isRead).length });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST() {
  try {
    const user = await requireUser();
    await withDbAsync(user.id, (db) => {
      for (const n of db.notifications) if (n.userId === user.id) n.isRead = true;
    });
    return ok({ read: true }, "All notifications marked as read.");
  } catch (err) {
    return handleApiError(err);
  }
}
