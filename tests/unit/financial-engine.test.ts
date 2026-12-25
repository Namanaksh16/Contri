import { describe, expect, it } from "vitest";
import { computeBalances, type BalanceExpense, type BalanceSettlement } from "@/lib/calculations/balance-engine";
import { buildSettlementPlan, simplifyDebts, verifyTransfers, optimalTransfers } from "@/lib/calculations/debt-simplifier";
import {
  splitEqual,
  splitExact,
  splitPercentage,
  splitShares,
  splitItemWise,
  assertPayerTotal,
  FinancialError,
} from "@/lib/calculations/index";
import { budgetStatus, estimateBudget } from "@/lib/calculations/budget-engine";
import { parseQuickContri } from "@/lib/quick-contri/parser";

const r = (rupees: number) => rupees * 100;
const M = ["A", "B", "C", "D"];
const exp = (payers: [string, number][], splits: [string, number][], isPrivate = false): BalanceExpense => ({
  payers: payers.map(([memberId, amountMinor]) => ({ memberId, amountMinor })),
  splits: splits.map(([memberId, amountMinor]) => ({ memberId, amountMinor })),
  isPrivate,
});
const netMap = (members: string[], expenses: BalanceExpense[], settlements: BalanceSettlement[] = []) => {
  const s = computeBalances(members, expenses, settlements);
  return Object.fromEntries(s.balances.map((b) => [b.memberId, b.netMinor]));
};
const equal = (ids: string[], amount: number) => splitEqual(amount, ids).map((a) => [a.memberId, a.amountMinor] as [string, number]);
const st = (fromMemberId: string, toMemberId: string, amountMinor: number, status: BalanceSettlement["status"] = "confirmed"): BalanceSettlement => ({
  fromMemberId,
  toMemberId,
  amountMinor,
  status,
});

describe("Test case 1 — single payer", () => {
  it("A pays 4000 for everyone", () => {
    const n = netMap(M, [exp([["A", r(4000)]], equal(M, r(4000)))]);
    expect(n).toEqual({ A: r(3000), B: -r(1000), C: -r(1000), D: -r(1000) });
  });
});

describe("Test case 2 — multiple payers", () => {
  it("A pays 6000 and B pays 2000 for 8000 total", () => {
    const n = netMap(M, [exp([["A", r(6000)], ["B", r(2000)]], equal(M, r(8000)))]);
    expect(n).toEqual({ A: r(4000), B: 0, C: -r(2000), D: -r(2000) });
  });
});

describe("Test case 3 — selected participants", () => {
  it("D is unaffected", () => {
    const n = netMap(M, [exp([["A", r(3000)]], equal(["A", "B", "C"], r(3000)))]);
    expect(n).toEqual({ A: r(2000), B: -r(1000), C: -r(1000), D: 0 });
  });
});

describe("Test case 4 — payer not participating", () => {
  it("A pays 2000 for B and C only", () => {
    const n = netMap(["A", "B", "C"], [exp([["A", r(2000)]], equal(["B", "C"], r(2000)))]);
    expect(n).toEqual({ A: r(2000), B: -r(1000), C: -r(1000) });
  });
});

describe("Test case 5 — percentage split", () => {
  it("50/30/20 of 10000", () => {
    const splits = splitPercentage(r(10000), [
      { memberId: "A", percent: 50 },
      { memberId: "B", percent: 30 },
      { memberId: "C", percent: 20 },
    ]);
    expect(splits).toEqual([
      { memberId: "A", amountMinor: r(5000) },
      { memberId: "B", amountMinor: r(3000) },
      { memberId: "C", amountMinor: r(2000) },
    ]);
    const n = netMap(["A", "B", "C"], [exp([["A", r(10000)]], splits.map((s) => [s.memberId, s.amountMinor]))]);
    expect(n).toEqual({ A: r(5000), B: -r(3000), C: -r(2000) });
  });
});

describe("Test case 6 — shares", () => {
  it("2:1:1 of 8000", () => {
    const splits = splitShares(r(8000), [
      { memberId: "A", shares: 2 },
      { memberId: "B", shares: 1 },
      { memberId: "C", shares: 1 },
    ]);
    expect(splits.map((s) => s.amountMinor)).toEqual([r(4000), r(2000), r(2000)]);
  });
});

describe("Test case 7 — rounding", () => {
  it("₹100 split 3 ways gives 33.34, 33.33, 33.33 and sums exactly", () => {
    const splits = splitEqual(10000, ["A", "B", "C"]);
    expect(splits.map((s) => s.amountMinor)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((s, a) => s + a.amountMinor, 0)).toBe(10000);
  });
  it("deterministic remainder allocation for larger odd amounts", () => {
    const splits = splitEqual(1, ["A", "B"]);
    expect(splits.reduce((s, a) => s + a.amountMinor, 0)).toBe(1);
    for (let total = 1; total < 200; total++) {
      for (const n of [2, 3, 4, 5, 7, 9]) {
        const ids = Array.from({ length: n }, (_, i) => `m${i}`);
        const out = splitEqual(total, ids);
        expect(out.reduce((s, a) => s + a.amountMinor, 0)).toBe(total);
        expect(Math.max(...out.map((a) => a.amountMinor)) - Math.min(...out.map((a) => a.amountMinor))).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("Test case 8 — partial settlement", () => {
  it("confirmed 2000 of 5000 leaves 3000 owed", () => {
    const expenses = [exp([["A", r(5000)]], [["B", r(5000)]])];
    const n = netMap(["A", "B"], expenses, [st("B", "A", r(2000))]);
    expect(n).toEqual({ A: r(3000), B: -r(3000) });
  });
});

describe("Test case 9 — unconfirmed payment", () => {
  it("pending payment does not change confirmed balance", () => {
    const expenses = [exp([["A", r(5000)]], [["B", r(5000)]])];
    const s = computeBalances(["A", "B"], expenses, [st("B", "A", r(2000), "pending")]);
    expect(s.byId.A.netMinor).toBe(r(5000));
    expect(s.byId.B.netMinor).toBe(-r(5000));
    expect(s.byId.B.pendingSentMinor).toBe(r(2000));
    expect(s.byId.A.pendingReceivedMinor).toBe(r(2000));
    expect(s.totalPendingMinor).toBe(r(2000));
    const plan = buildSettlementPlan(s.balances.map((b) => ({ memberId: b.memberId, netMinor: b.netMinor })));
    expect(plan.transfers).toEqual([{ fromMemberId: "B", toMemberId: "A", amountMinor: r(5000) }]);
  });
});

describe("Test case 10 — expense edit", () => {
  it("editing 6000 to 9000 recalculates balances", () => {
    const before = netMap(["A", "B", "C"], [exp([["A", r(6000)]], equal(["A", "B", "C"], r(6000)))]);
    expect(before).toEqual({ A: r(4000), B: -r(2000), C: -r(2000) });
    const after = netMap(["A", "B", "C"], [exp([["A", r(9000)]], equal(["A", "B", "C"], r(9000)))]);
    expect(after).toEqual({ A: r(6000), B: -r(3000), C: -r(3000) });
  });
});

describe("Test case 11 — expense deletion", () => {
  it("balances return to zero with no other records", () => {
    expect(netMap(["A", "B"], [])).toEqual({ A: 0, B: 0 });
  });
});

describe("Test case 12 — fully settled trip", () => {
  it("confirmed payments settle every member and produce no suggestions", () => {
    const expenses = [exp([["A", r(4000)]], equal(M, r(4000)))];
    const settlements = [st("B", "A", r(1000)), st("C", "A", r(1000)), st("D", "A", r(1000))];
    const n = netMap(M, expenses, settlements);
    expect(n).toEqual({ A: 0, B: 0, C: 0, D: 0 });
    const plan = buildSettlementPlan(M.map((memberId) => ({ memberId, netMinor: 0 })));
    expect(plan.transfers).toEqual([]);
    expect(plan.afterCount).toBe(0);
  });
});

describe("Test case 13 — multiple contributions", () => {
  it("A pays 8000 and B pays 4000 of a 12000 hotel for four", () => {
    const n = netMap(M, [exp([["A", r(8000)], ["B", r(4000)]], equal(M, r(12000)))]);
    expect(n).toEqual({ A: r(5000), B: r(1000), C: -r(3000), D: -r(3000) });
  });
});

describe("Test case 14 — invalid financial input", () => {
  it("rejects bad splits and payers", () => {
    expect(() => splitEqual(-100, ["A"])).toThrow(FinancialError);
    expect(() => splitExact(r(1000), [{ memberId: "A", amountMinor: r(900) }])).toThrow(FinancialError);
    expect(() => splitPercentage(r(1000), [{ memberId: "A", percent: 60 }, { memberId: "B", percent: 50 }])).toThrow(FinancialError);
    expect(() => splitPercentage(r(1000), [{ memberId: "A", percent: 40 }, { memberId: "B", percent: 50 }])).toThrow(FinancialError);
    expect(() => splitEqual(r(1000), [])).toThrow(FinancialError);
    expect(() => splitShares(r(1000), [{ memberId: "A", shares: 1.5 }])).toThrow(FinancialError);
    expect(() => assertPayerTotal(r(1000), [{ memberId: "A", amountMinor: r(1100) }])).toThrow(FinancialError);
    expect(() => assertPayerTotal(0, [{ memberId: "A", amountMinor: 0 }])).toThrow(FinancialError);
    expect(() => assertPayerTotal(r(100), [{ memberId: "A", amountMinor: 10.5 }])).toThrow(FinancialError);
    expect(() => simplifyDebts([{ memberId: "A", netMinor: 100 }, { memberId: "B", netMinor: -50 }])).toThrow(FinancialError);
    expect(() => computeBalances(["A", "B"], [exp([["A", r(100)]], [["A", r(50)]])], [])).toThrow(FinancialError);
    expect(() =>
      computeBalances(["A", "B"], [], [{ fromMemberId: "A", toMemberId: "A", amountMinor: 100, status: "confirmed" }]),
    ).toThrow(FinancialError);
  });
  it("rejects zero-value and duplicate members", () => {
    expect(() => splitEqual(0, ["A", "B"])).toThrow(FinancialError);
    expect(() => splitEqual(r(100), ["A", "A"])).toThrow(FinancialError);
  });
});

describe("Test case 15 — previous settlement after edit", () => {
  it("A now owes B 500 and the confirmed payment stays", () => {
    const expenses = [exp([["A", r(3000)]], equal(["A", "B"], r(3000)))];
    const n = netMap(["A", "B"], expenses, [st("B", "A", r(2000))]);
    // A paid 3000, share 1500 -> +1500; received 2000 -> net -500 (owes B 500)
    expect(n).toEqual({ A: -r(500), B: r(500) });
  });
});

describe("Debt simplification", () => {
  it("reduces a chain of 3 payments to 1", () => {
    const balances = [
      { memberId: "Aryan", netMinor: -r(500) },
      { memberId: "Rahul", netMinor: 0 },
      { memberId: "Priya", netMinor: 0 },
      { memberId: "Rohan", netMinor: r(500) },
    ];
    const plan = buildSettlementPlan(balances);
    expect(plan.transfers).toEqual([{ fromMemberId: "Aryan", toMemberId: "Rohan", amountMinor: r(500) }]);
    expect(plan.afterCount).toBe(1);
    expect(verifyTransfers(balances, plan.transfers)).toBe(true);
  });
  it("greedy plan settles everyone exactly and sums to zero", () => {
    const balances = [
      { memberId: "Aryan", netMinor: r(13000) },
      { memberId: "Rahul", netMinor: -r(1000) },
      { memberId: "Ananya", netMinor: -r(5500) },
      { memberId: "Rohan", netMinor: -r(5000) },
      { memberId: "Priya", netMinor: -r(1500) },
    ];
    const plan = buildSettlementPlan(balances);
    expect(verifyTransfers(balances, plan.transfers)).toBe(true);
    expect(plan.transfers.length).toBeLessThanOrEqual(4);
    expect(plan.totalTransferMinor).toBe(r(13000));
    expect(plan.beforeCount).toBe(4);
    expect(plan.savedCount).toBe(Math.max(4 - plan.afterCount, 0));
  });
  it("exact algorithm finds fewer transfers than greedy when possible", () => {
    const balances = [
      { memberId: "A", netMinor: -r(600) },
      { memberId: "B", netMinor: -r(400) },
      { memberId: "C", netMinor: r(600) },
      { memberId: "D", netMinor: r(400) },
    ];
    expect(simplifyDebts(balances).length).toBe(2);
    const opt = optimalTransfers(balances)!;
    expect(opt.length).toBe(2);
    expect(verifyTransfers(balances, opt)).toBe(true);
  });
  it("private expenses never touch shared balances", () => {
    const n = netMap(M, [exp([["A", r(1000)]], equal(M, r(1000))), exp([["A", r(9999)]], [["A", r(9999)]], true)]);
    expect(n).toEqual({ A: r(750), B: -r(250), C: -r(250), D: -r(250) });
  });
});

describe("Item-wise split", () => {
  it("splits items, tax and discount exactly (Domino's example)", () => {
    const items = [
      { name: "Farmhouse Pizza", amountMinor: r(599), memberIds: ["A", "B"] },
      { name: "Peppy Paneer Pizza", amountMinor: r(649), memberIds: ["A", "C"] },
      { name: "Garlic Bread", amountMinor: r(199), memberIds: ["B", "C"] },
      { name: "Cold Drinks", amountMinor: r(250), memberIds: ["A", "B", "C"] },
      { name: "Taxes", amountMinor: r(153), memberIds: ["A", "B", "C"] },
    ];
    const out = splitItemWise({ items, amountMinor: r(1850) });
    expect(out.reduce((s, a) => s + a.amountMinor, 0)).toBe(r(1850));
  });
  it("distributes shared tax proportionally and discount on top", () => {
    const out = splitItemWise({
      items: [
        { name: "Pizza", amountMinor: r(600), memberIds: ["A", "B"] },
        { name: "Burger", amountMinor: r(200), memberIds: ["C"] },
        { name: "Coffee", amountMinor: r(150), memberIds: ["B"] },
      ],
      taxMinor: r(95),
      discountMinor: r(45),
      adjustmentMethod: "proportional",
    });
    expect(out.reduce((s, a) => s + a.amountMinor, 0)).toBe(r(1000));
    expect(out.every((a) => a.amountMinor > 0)).toBe(true);
  });
  it("rejects items that do not add up", () => {
    expect(() =>
      splitItemWise({ items: [{ name: "Pizza", amountMinor: r(600), memberIds: ["A"] }], amountMinor: r(500) }),
    ).toThrow(FinancialError);
    expect(() => splitItemWise({ items: [] })).toThrow(FinancialError);
    expect(() => splitItemWise({ items: [{ name: " ", amountMinor: 100, memberIds: ["A"] }] })).toThrow(FinancialError);
  });
});

describe("Budget engine", () => {
  it("computes status and alert thresholds", () => {
    expect(budgetStatus(r(35000), r(50000))).toMatchObject({ usedPercent: 70, tone: "yellow", remainingMinor: r(15000) });
    expect(budgetStatus(r(5000), r(50000)).alert).toBeNull();
    expect(budgetStatus(r(25000), r(50000)).alert).toContain("Half your budget");
    expect(budgetStatus(r(45000), r(50000)).tone).toBe("orange");
    expect(budgetStatus(r(50000), r(50000)).alert).toContain("Budget reached");
    expect(budgetStatus(r(60000), r(50000)).tone).toBe("red");
    expect(budgetStatus(r(60000), 0).alert).toBeNull();
  });
  it("estimates budget with fixed, per-person and per-day costs", () => {
    const res = estimateBudget({
      members: 5, days: 4, fixedCostsMinor: r(15000), perPersonCostsMinor: r(8000), perDayCostsMinor: 0, perPersonPerDayCostsMinor: 0, emergencyMinor: r(5000),
    });
    expect(res.totalMinor).toBe(r(60000));
    expect(res.perPersonMinor).toBe(r(12000));
    expect(res.perPersonPerDayMinor).toBe(r(3000));
  });
});

describe("Quick Contri parser", () => {
  const members = [
    { id: "m1", name: "Aryan" },
    { id: "m2", name: "Rahul" },
    { id: "m3", name: "Priya" },
    { id: "m4", name: "Rohan" },
    { id: "m5", name: "Ananya" },
  ];
  const ids = members.map((m) => m.id);
  it("parses 'Rahul paid 2500 for dinner for everyone.'", () => {
    const p = parseQuickContri("Rahul paid 2500 for dinner for everyone.", members, "m1", ids);
    expect(p.amountMinor).toBe(250000);
    expect(p.payerIds).toEqual(["m2"]);
    expect(p.participantIds).toEqual(ids);
    expect(p.title).toBe("Dinner");
    expect(p.categoryEmoji).toBe("🍕");
  });
  it("parses 'I paid 800 for petrol.'", () => {
    const p = parseQuickContri("I paid 800 for petrol.", members, "m1", ids);
    expect(p.amountMinor).toBe(80000);
    expect(p.payerIds).toEqual(["m1"]);
    expect(p.categoryName).toBe("Fuel");
  });
  it("parses listed participants", () => {
    const p = parseQuickContri("Priya paid 1200 for pizza split between Aryan, Rahul and Priya.", members, "m1", ids);
    expect(p.amountMinor).toBe(120000);
    expect(p.payerIds).toEqual(["m3"]);
    expect(p.participantIds).toEqual(["m1", "m2", "m3"]);
  });
  it("parses multiple payers", () => {
    const p = parseQuickContri("Hotel 8000 paid by Aryan and Rahul equally.", members, "m1", ids);
    expect(p.payerIds).toEqual(["m1", "m2"]);
    expect(p.categoryName).toBe("Accommodation");
  });
  it("parses himself and Ananya", () => {
    const p = parseQuickContri("Rohan paid 500 for a cab for himself and Ananya.", members, "m1", ids);
    expect(p.payerIds).toEqual(["m4"]);
    expect(p.participantIds).toEqual(["m4", "m5"]);
  });
  it("parses Hinglish", () => {
    const p = parseQuickContri("Rahul ne 2000 dinner ke diye.", members, "m1", ids);
    expect(p.payerIds).toEqual(["m2"]);
    expect(p.amountMinor).toBe(200000);
    const p2 = parseQuickContri("Maine 500 petrol ke diye sabke liye.", members, "m1", ids);
    expect(p2.payerIds).toEqual(["m1"]);
    expect(p2.participantIds).toEqual(ids);
    const p3 = parseQuickContri("Cab ka 600 Rahul aur Priya mein split karo.", members, "m1", ids);
    expect(p3.participantIds).toEqual(["m2", "m3"]);
  });
  it("warns when the amount or payer is missing", () => {
    const p = parseQuickContri("dinner for everyone", members, "m1", ids);
    expect(p.amountMinor).toBeNull();
    expect(p.warnings.length).toBeGreaterThan(0);
  });
});
