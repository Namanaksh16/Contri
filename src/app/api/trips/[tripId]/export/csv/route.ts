import { requireUser } from "@/lib/auth";
import { readDbAsync } from "@/lib/store";
import { ApiError } from "@/lib/api";
import { getTripDetail } from "@/lib/services/trip.service";
import { csvCell } from "@/lib/csv";

type Ctx = { params: Promise<{ tripId: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { tripId } = await ctx.params;
    const db = await readDbAsync(user.id);
    const detail = getTripDetail(db, tripId, user.id);
    const nameOf = (id: string) => detail.members.find((m) => m.id === id)?.displayName ?? "Unknown";
    const rows: string[][] = [
      ["Contri Trip Report", detail.trip.name],
      ["Destination", detail.trip.destination],
      ["Dates", `${detail.trip.startDate ?? "-"} to ${detail.trip.endDate ?? "-"}`],
      ["Currency", detail.trip.baseCurrency],
      [],
      ["Date", "Title", "Category", "Amount (minor)", "Paid by", "Split between", "Method", "Private"],
    ];
    for (const e of detail.expenses.filter((x) => !x.isHidden)) {
      rows.push([
        e.date.slice(0, 16).replace("T", " "),
        e.title,
        e.categoryName,
        String(e.amountMinor),
        e.payers.map((p) => nameOf(p.memberId)).join(" + "),
        e.splits.map((s) => nameOf(s.memberId)).join(", "),
        e.splitMethod,
        e.isPrivate ? "yes" : "no",
      ]);
    }
    rows.push([], ["Member", "Paid (minor)", "Share (minor)", "Net balance (minor)"]);
    for (const b of detail.balances) {
      rows.push([nameOf(b.memberId), String(b.paidMinor), String(b.shareMinor), String(b.netMinor)]);
    }
    rows.push([], ["Suggested payments", "From", "To", "Amount (minor)"]);
    detail.plan.transfers.forEach((t, i) => rows.push([String(i + 1), nameOf(t.fromMemberId), nameOf(t.toMemberId), String(t.amountMinor)]));
    rows.push([], ["Settlement history", "From", "To", "Amount (minor)", "Method", "Status", "Date"]);
    for (const s of detail.settlements) {
      rows.push([String(detail.settlements.indexOf(s) + 1), nameOf(s.fromMemberId), nameOf(s.toMemberId), String(s.amountMinor), s.method, s.status, s.createdAt.slice(0, 16).replace("T", " ")]);
    }

    const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
    const safeName = detail.trip.name.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "trip";
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="contri-${safeName}-report.csv"`,
      },
    });
  } catch (err) {
    if (err instanceof ApiError) {
      return Response.json({ success: false, error: { code: err.code, message: err.message } }, { status: err.status });
    }
    return Response.json({ success: false, error: { code: "INTERNAL_ERROR", message: "Could not build the CSV." } }, { status: 500 });
  }
}
