// Runtime smoke test: drives the real running server through the demo flow.
const BASE = process.env.SMOKE_BASE ?? "http://127.0.0.1:3100";
let cookie = "";

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, json };
}

function assert(cond, label) {
  if (!cond) {
    console.error("FAIL:", label);
    process.exitCode = 1;
  } else {
    console.log("ok  -", label);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 30; i++) {
  try {
    const r = await fetch(BASE + "/");
    if (r.ok) break;
  } catch { /* retry */ }
  await sleep(500);
}

// 1. Landing page
const landing = await fetch(BASE + "/");
assert(landing.status === 200, "landing page responds 200");
const landingHtml = await landing.text();
assert(landingHtml.includes("Trips end."), "landing page shows hero headline");

// 2. Demo signup
const demo = await call("POST", "/api/auth/demo");
assert(demo.status === 200 && demo.json?.success, "demo login works");
assert(Boolean(cookie), "session cookie set");

// 3. Trips
const tripsRes = await call("GET", "/api/trips");
const trips = tripsRes.json.data;
assert(trips.length === 4, `demo has 4 seed trips (got ${trips.length})`);
const goa = trips.find((t) => t.trip.name.includes("Goa"));
assert(Boolean(goa), "Goa trip exists");
assert(goa.totalMinor === 3500000, `Goa total is ₹35,000 (got ${goa.totalMinor})`);
assert(goa.myBalanceMinor === 1300000, `Aryan receives ₹13,000 (got ${goa.myBalanceMinor})`);
assert(goa.progress < 100 && goa.progress >= 0, `Goa settlement progress is partial (${goa.progress}%)`);

const manali = trips.find((t) => t.trip.name.includes("Manali"));
assert(manali.trip.status === "settled" && manali.progress === 100, "Manali is settled with 100% progress");
assert(manali.totalMinor === 7800000, `Manali total is ₹78,000 (got ${manali.totalMinor})`);
assert(manali.myBalanceMinor === 0, "Manali Aryan balance is zero");

// 4. Trip detail / balances / plan
const detailRes = await call("GET", `/api/trips/${goa.trip.id}`);
const d = detailRes.json.data;
assert(d.expenses.length === 8, `Goa has 8 expenses (got ${d.expenses.length})`);
const netSum = d.balances.reduce((s, b) => s + b.netMinor, 0);
assert(netSum === 0, "sum of net balances is zero");
const nameOf = (id) => d.members.find((m) => m.id === id)?.displayName;
const planText = d.plan.transfers.map((t) => `${nameOf(t.fromMemberId)}->${nameOf(t.toMemberId)}:${t.amountMinor}`).join(", ");
assert(d.plan.transfers.length === 4, `Goa plan has 4 transfers (got ${d.plan.transfers.length}: ${planText})`);
assert(d.plan.transfers.every((t) => t.toMemberId === d.currentMemberId), "all Goa transfers go to Aryan");
assert(d.budget.usedPercent === 70 && d.budget.remainingMinor === 1500000, `Goa budget used 70%, ₹15,000 left (got ${d.budget.usedPercent}%)`);

// 5. Add expense (equal split, 3 participants) and verify balances
const others = d.members.filter((m) => m.id !== d.currentMemberId);
const roommateIds = [d.currentMemberId, others[0].id, others[1].id];
const before = Object.fromEntries(d.balances.map((b) => [b.memberId, b.netMinor]));
const addRes = await call("POST", `/api/trips/${goa.trip.id}/expenses`, {
  title: "Test Dinner",
  amountMinor: 100000, // ₹1,000 split 3 ways -> 333.34 / 33.33 / 33.33? in paise: 100000/3 = 33334,33333,33333
  categoryName: "Food & Drinks",
  categoryEmoji: "🍕",
  splitMethod: "equal",
  paidBy: [{ memberId: d.currentMemberId, amountMinor: 100000 }],
  splitBetween: roommateIds,
  notes: "",
  date: new Date().toISOString(),
  isPrivate: false,
  idempotencyKey: "smoke-test-key-1",
});
assert(addRes.status === 201, `expense created (status ${addRes.status})`);
const splits = addRes.json?.data?.splits ?? [];
const splitSum = splits.reduce((s, x) => s + x.amountMinor, 0);
assert(splitSum === 100000, `equal split sums exactly to ₹1,000 (got ${splitSum})`);
const splitValues = splits.map((s) => s.amountMinor).sort().join(",");
assert(splitValues === "33333,33333,33334", `₹1,000/3 rounds deterministically (${splitValues})`);

// Duplicate idempotency key returns same expense
const dupRes = await call("POST", `/api/trips/${goa.trip.id}/expenses`, {
  title: "Test Dinner", amountMinor: 100000, categoryName: "Food & Drinks", categoryEmoji: "🍕", splitMethod: "equal",
  paidBy: [{ memberId: d.currentMemberId, amountMinor: 100000 }], splitBetween: roommateIds, notes: "", date: new Date().toISOString(), isPrivate: false, idempotencyKey: "smoke-test-key-1",
});
assert(dupRes.json?.data?.id === addRes.json?.data?.id, "duplicate idempotency key does not create a second expense");

const afterDetail = (await call("GET", `/api/trips/${goa.trip.id}`)).json.data;
const afterNetSum = afterDetail.balances.reduce((s, b) => s + b.netMinor, 0);
assert(afterNetSum === 0, "net balances still sum to zero after adding expense");
assert(afterDetail.totalExpensesMinor === 3600000, `total is now ₹36,000 (got ${afterDetail.totalExpensesMinor})`);
const myAfter = afterDetail.balances.find((b) => b.memberId === d.currentMemberId).netMinor;
assert(myAfter === before[d.currentMemberId] + (100000 - 33334), `Aryan net increased by paid minus share (${myAfter - before[d.currentMemberId]})`);

// 6. Invalid expense rejected
const bad = await call("POST", `/api/trips/${goa.trip.id}/expenses`, {
  title: "Bad split", amountMinor: 10000, categoryName: "Food & Drinks", categoryEmoji: "🍕", splitMethod: "percentage",
  paidBy: [{ memberId: d.currentMemberId, amountMinor: 10000 }], splitBetween: roommateIds,
  percentages: [{ memberId: roommateIds[0], percent: 60 }, { memberId: roommateIds[1], percent: 30 }],
  notes: "", date: new Date().toISOString(), isPrivate: false,
});
assert(bad.status === 422, `percentages not summing to 100 are rejected (status ${bad.status})`);

// 7. Private expense does not affect shared balances
const privateRes = await call("POST", `/api/trips/${goa.trip.id}/expenses`, {
  title: "Private snack", amountMinor: 5000, categoryName: "Food & Drinks", categoryEmoji: "🍕", splitMethod: "personal",
  paidBy: [{ memberId: d.currentMemberId, amountMinor: 5000 }], splitBetween: [], notes: "", date: new Date().toISOString(), isPrivate: true,
});
assert(privateRes.status === 201, "personal expense created");
const privDetail = (await call("GET", `/api/trips/${goa.trip.id}`)).json.data;
assert(privDetail.totalExpensesMinor === 3600000, "private expense excluded from shared totals");
assert(privDetail.balances.find((b) => b.memberId === d.currentMemberId).netMinor === myAfter, "private expense does not change net balance");
assert(privDetail.personalSpendMinor === 5000, "personal spend tracked separately");

// 8. Settlement workflow: record (pending) does not change net, confirm does
const debtorId = others[1].id;
const payRes = await call("POST", `/api/trips/${goa.trip.id}/settlements`, {
  fromMemberId: debtorId,
  toMemberId: d.currentMemberId,
  amountMinor: 20000,
  method: "cash",
  reference: "SMOKE-1",
  notes: "partial",
  idempotencyKey: "smoke-settle-1",
});
assert(payRes.status === 201 && payRes.json?.data?.status === "pending", `payment recorded as pending (status ${payRes.status})`);
const stId = payRes.json?.data?.id;
const pendingDetail = (await call("GET", `/api/trips/${goa.trip.id}`)).json.data;
assert(pendingDetail.balances.find((b) => b.memberId === debtorId).netMinor === afterDetail.balances.find((b) => b.memberId === debtorId).netMinor, "pending payment does not change confirmed balance");
assert(pendingDetail.balances.find((b) => b.memberId === d.currentMemberId).pendingReceivedMinor === 20000, "pending amount shown separately");

// Same idempotency key -> no duplicate settlement
const payDup = await call("POST", `/api/trips/${goa.trip.id}/settlements`, {
  fromMemberId: debtorId, toMemberId: d.currentMemberId, amountMinor: 20000, method: "cash", reference: "SMOKE-1", notes: "partial", idempotencyKey: "smoke-settle-1",
});
assert(payDup.json?.data?.id === stId, "duplicate settlement request is idempotent");

// Confirm as receiver (current user)
const confirmRes = await call("POST", `/api/settlements/${stId}/confirm`);
assert(confirmRes.status === 200, `receiver confirms payment (status ${confirmRes.status})`);
const confirmedDetail = confirmRes.json.data;
const debtorAfter = confirmedDetail.balances.find((b) => b.memberId === debtorId).netMinor;
const debtorBefore = afterDetail.balances.find((b) => b.memberId === debtorId).netMinor;
assert(debtorAfter === debtorBefore + 20000, "confirmed payment reduces debtor's debt by the paid amount");
assert(confirmedDetail.balances.reduce((s, b) => s + b.netMinor, 0) === 0, "balances still sum to zero after settlement");

// 9. Confirm attempt by non-receiver is blocked: create payment to another guest, confirm with owner allowed only if receiver is guest (manager). Test unauthorized confirm via forged id is not possible as single user; test reject flow.
const pay2 = await call("POST", `/api/trips/${goa.trip.id}/settlements`, {
  fromMemberId: debtorId, toMemberId: d.currentMemberId, amountMinor: 1000, method: "upi", reference: "", notes: "", idempotencyKey: "smoke-settle-2",
});
const st2 = pay2.json.data.id;
const cancelRes = await call("POST", `/api/settlements/${st2}/cancel`);
assert(cancelRes.status === 200 && cancelRes.json.data.status === "cancelled", "sender cancels pending payment");

// 10. Preview API
const previewRes = await call("POST", "/api/expenses/preview", {
  tripId: goa.trip.id, title: "Preview", amountMinor: 400000, categoryName: "Food & Drinks", categoryEmoji: "🍕",
  splitMethod: "shares", paidBy: [{ memberId: d.currentMemberId, amountMinor: 400000 }], splitBetween: roommateIds,
  shares: [{ memberId: roommateIds[0], shares: 2 }, { memberId: roommateIds[1], shares: 1 }, { memberId: roommateIds[2], shares: 1 }],
  notes: "", date: new Date().toISOString(), isPrivate: false,
});
assert(previewRes.status === 200, `preview endpoint works (status ${previewRes.status})`);
if (previewRes.status === 200) {
  const rows = previewRes.json.data.rows;
  assert(rows.some((r) => r.shareMinor === 200000), "shares preview gives 2-share member ₹2,000 of ₹4,000");
}

// 11. Quick Contri parse
const parseRes = await call("POST", "/api/expenses/parse", { tripId: goa.trip.id, text: "Rahul paid 2500 for dinner for everyone." });
assert(parseRes.status === 200 && parseRes.json.data.amountMinor === 250000, "Quick Contri parses amount");
assert(parseRes.json.data.categoryName === "Food & Drinks", "Quick Contri detects category");

// 12. Analytics + wrapped + CSV
const analyticsRes = await call("GET", `/api/trips/${goa.trip.id}/analytics`);
assert(analyticsRes.status === 200 && analyticsRes.json.data.insights.length > 0, "analytics returns insights");
const wrappedRes = await call("GET", `/api/trips/${goa.trip.id}/wrapped`);
assert(wrappedRes.status === 200 && wrappedRes.json.data.categories.length > 0, "wrapped returns category stats");
const csvRes = await fetch(BASE + `/api/trips/${goa.trip.id}/export/csv`, { headers: { Cookie: cookie } });
assert(csvRes.status === 200 && (await csvRes.text()).includes("Suggested payments"), "CSV export works");

// 13. Games result
const gameRes = await call("POST", `/api/trips/${goa.trip.id}/games`, { gameType: "spin", title: "Spin the Squad", winnerMemberId: others[0].id, detail: "Who pays?" });
assert(gameRes.status === 201, "game result recorded");

// 14. Achievements + profile
const achRes = await call("GET", "/api/achievements");
assert(achRes.status === 200 && achRes.json.data.unlockedCount > 0, `achievements unlocked in demo (${achRes.json.data.unlockedCount})`);
const meRes = await call("GET", "/api/users/me");
assert(meRes.status === 200 && meRes.json.data.user.xp > 0, `XP awarded (${meRes.json.data.user.xp})`);

// 15. Trip creation + auth for real account
const signup = await call("POST", "/api/auth/signup", { fullName: "Smoke Tester", username: "smoke_tester", email: "smoke@example.com", password: "password123" });
if (signup.status === 409) {
  const login = await call("POST", "/api/auth/login", { email: "smoke@example.com", password: "password123" });
  assert(login.status === 200, "existing test account logs in");
} else {
  assert(signup.status === 201, `signup works (status ${signup.status})`);
}
const createdTrip = await call("POST", "/api/trips", {
  name: "Smoke Test Trip", destination: "Pune", description: "", tripType: "Road Trip", emoji: "🚗", cover: "road",
  baseCurrency: "INR", startDate: "2026-12-26", endDate: "2026-12-27", budgetMinor: 500000,
  members: [{ displayName: "Friend One" }, { displayName: "Friend Two" }],
});
assert(createdTrip.status === 201, `trip created via wizard API (status ${createdTrip.status})`);
const cd = createdTrip.json.data;
assert(cd.members.length === 3 && cd.currentMemberId === cd.members.find((m) => m.role === "owner").id, "new trip has owner + 2 guest members");
const addExp = await call("POST", `/api/trips/${cd.trip.id}/expenses`, {
  title: "Petrol", amountMinor: 300000, categoryName: "Fuel", categoryEmoji: "⛽", splitMethod: "equal",
  paidBy: [{ memberId: cd.currentMemberId, amountMinor: 300000 }], splitBetween: cd.members.map((m) => m.id),
  notes: "", date: "2026-12-26T10:00:00.000Z", isPrivate: false,
});
assert(addExp.status === 201, "expense added on new trip");
const cdMid = (await call("GET", `/api/trips/${cd.trip.id}`)).json.data;
const friend = cd.members.find((m) => m.role !== "owner");
assert(cdMid.balances.find((b) => b.memberId === friend.id).netMinor === -100000, "new trip: friend's net is -₹1,000 (their 1/3 share of ₹3,000)");
// Owner records cash payment for guest, then confirms it as manager (receiver is guest)
const rec = await call("POST", `/api/trips/${cd.trip.id}/settlements`, { fromMemberId: friend.id, toMemberId: cd.currentMemberId, amountMinor: 100000, method: "cash", reference: "", notes: "" });
assert(rec.status === 201, "manager records payment for guest member");
const conf = await call("POST", `/api/settlements/${rec.json.data.id}/confirm`);
assert(conf.status === 200, "manager confirms payment to guest receiver");
const cd2 = (await call("GET", `/api/trips/${cd.trip.id}`)).json.data;
assert(cd2.balances.find((b) => b.memberId === friend.id).netMinor === 0, "guest balance becomes zero after their confirmed ₹1,000 payment");

// 16. Logout and access control
await call("POST", "/api/auth/logout");
const unauth = await call("GET", "/api/trips");
assert(unauth.status === 401, `unauthenticated API request is rejected (status ${unauth.status})`);

console.log(process.exitCode ? "\nSMOKE FAILED" : "\nSMOKE PASSED");
