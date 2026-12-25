import { ApiError, handleApiError, ok, parseBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { newId, nowIso, readDbAsync, withDbAsync } from "@/lib/store";
import { formatMoney } from "@/lib/calculations/money";
import { reminderSchema } from "@/lib/validations/schemas";
import type { ReminderRecord } from "@/types";

type Ctx = { params: Promise<{ settlementId: string }> };
const schema = reminderSchema;

function buildReminderMessage(
  personality: "professional" | "friendly" | "funny" | "genz" | "desi" | "custom",
  name: string,
  amount: string,
  tripName: string,
  custom?: string,
): string {
  switch (personality) {
    case "professional":
      return `Hi ${name}, you have an outstanding balance of ${amount} for our ${tripName} trip. Please settle it when convenient.`;
    case "friendly":
      return `Hey ${name}! Just a reminder about the ${amount} from our ${tripName} trip 😊`;
    case "funny":
      return `Hey bro, my wallet still remembers our ${tripName} trip. ${amount} is waiting for its return journey 😂`;
    case "genz":
      return `Bestie, that ${amount} from ${tripName} needs its redemption arc 💀`;
    case "desi":
      return `Bhai ${tripName} se toh wapas aa gaye, ab ${amount} bhi wapas aa jaaye toh maza aa jaaye 😂`;
    default:
      return (custom ?? "").trim() || `Hey ${name}, please settle ${amount} for ${tripName}.`;
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { settlementId } = await ctx.params;
    const input = schema.parse(await parseBody(req));
    const db = await readDbAsync(user.id);
    const settlement = db.settlements.find((s) => s.id === settlementId);
    if (!settlement) throw new ApiError("NOT_FOUND", "Payment not found.", 404);
    const trip = db.trips.find((t) => t.id === settlement.tripId);
    if (!trip) throw new ApiError("NOT_FOUND", "Trip not found.", 404);
    const actor = db.members.find((m) => m.tripId === trip.id && m.userId === user.id && m.status === "active");
    if (!actor) throw new ApiError("FORBIDDEN", "You do not have access to this trip.", 403);
    const receiver = db.members.find((m) => m.id === settlement.toMemberId);
    const sender = db.members.find((m) => m.id === settlement.fromMemberId);
    if (!receiver || !sender) throw new ApiError("NOT_FOUND", "Member not found.", 404);
    if (settlement.status !== "pending") throw new ApiError("INVALID_STATE", "This payment is not pending.", 409);

    const message = buildReminderMessage(
      input.personality,
      receiver.displayName,
      formatMoney(settlement.amountMinor, settlement.currency),
      trip.name,
      input.customMessage,
    );
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";
    const link = `${siteUrl}/trips/${trip.id}?tab=settle`;
    const record: ReminderRecord = {
      id: newId(),
      tripId: trip.id,
      senderMemberId: actor.id,
      receiverMemberId: receiver.id,
      amountMinor: settlement.amountMinor,
      personality: input.personality,
      message,
      createdAt: nowIso(),
    };
    await withDbAsync(user.id, (d) => {
      d.reminders.push(record);
    });
    return ok({
      reminder: record,
      waUrl: `https://wa.me/?text=${encodeURIComponent(`${message}\n${link}`)}`,
      link,
    }, "Reminder ready. Share it on WhatsApp when you want.");
  } catch (err) {
    return handleApiError(err);
  }
}
