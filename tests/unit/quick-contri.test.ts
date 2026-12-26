import { describe, expect, it } from "vitest";
import { parseQuickContri } from "@/lib/quick-contri/parser";

const MEMBERS = [
  { id: "m1", name: "Aryan Sharma" },
  { id: "m2", name: "Rahul Verma" },
  { id: "m3", name: "Priya Singh" },
  { id: "m4", name: "Rohan Mehta" },
];
const ALL_IDS = MEMBERS.map((m) => m.id);

describe("Quick Contri parser", () => {
  it("parses English dinner split for everyone", () => {
    const res = parseQuickContri("Rahul paid 2500 for dinner for everyone.", MEMBERS, "m1", ALL_IDS);
    expect(res.amountMinor).toBe(250000);
    expect(res.categoryName).toBe("Food & Drinks");
    expect(res.payerIds).toEqual(["m2"]);
    expect(res.participantIds).toEqual(ALL_IDS);
    expect(res.splitScope).toBe("all");
  });

  it("supports k-shorthand amounts like 2k and 1.5k", () => {
    const a = parseQuickContri("I paid 2k for hotel", MEMBERS, "m1", ALL_IDS);
    const b = parseQuickContri("Priya paid 1.5k for coffee", MEMBERS, "m1", ALL_IDS);
    expect(a.amountMinor).toBe(200000);
    expect(a.categoryName).toBe("Accommodation");
    expect(a.payerIds).toEqual(["m1"]);
    expect(b.amountMinor).toBe(150000);
    expect(b.categoryName).toBe("Cafe");
  });

  it("parses Hinglish 'ne' and 'sabke liye'", () => {
    const res = parseQuickContri("Maine 500 petrol ke diye sabke liye.", MEMBERS, "m1", ALL_IDS);
    expect(res.amountMinor).toBe(50000);
    expect(res.categoryName).toBe("Fuel");
    expect(res.payerIds).toEqual(["m1"]);
    expect(res.splitScope).toBe("all");
  });

  it("matches unique first names for multi-payer and participants", () => {
    const res = parseQuickContri("Hotel 8000 paid by Aryan and Rahul equally.", MEMBERS, "m1", ALL_IDS);
    expect(res.amountMinor).toBe(800000);
    expect(res.payerIds).toEqual(["m1", "m2"]);
  });

  it("handles 'himself and <member>' and 'me and <member>'", () => {
    const r1 = parseQuickContri("Rohan paid 500 for a cab for himself and Priya.", MEMBERS, "m1", ALL_IDS);
    expect(r1.payerIds).toEqual(["m4"]);
    expect(r1.participantIds).toEqual(["m4", "m3"]);
    expect(r1.splitScope).toBe("listed");

    const r2 = parseQuickContri("Priya paid 600 for lunch between me and Rahul.", MEMBERS, "m1", ALL_IDS);
    expect(r2.payerIds).toEqual(["m3"]);
    expect(r2.participantIds).toEqual(["m1", "m2"]);
  });

  it("parses Hinglish 'mein split karo' and 'ke liye'", () => {
    const r1 = parseQuickContri("Cab ka 600 Rahul aur Priya mein split karo.", MEMBERS, "m1", ALL_IDS);
    expect(r1.amountMinor).toBe(60000);
    expect(r1.categoryName).toBe("Transportation");
    expect(r1.participantIds).toEqual(["m2", "m3"]);

    const r2 = parseQuickContri("Rohan ne 400 diye Priya ke liye", MEMBERS, "m1", ALL_IDS);
    expect(r2.payerIds).toEqual(["m4"]);
    expect(r2.participantIds).toEqual(["m3"]);
  });

  it("extracts a descriptive fallback title when category is Miscellaneous", () => {
    const res = parseQuickContri("Rahul paid 700 for Dhol and flowers", MEMBERS, "m1", ALL_IDS);
    expect(res.categoryName).toBe("Miscellaneous");
    expect(res.title).toBe("Dhol flowers");
  });
});
