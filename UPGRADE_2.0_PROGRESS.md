# Contri 2.0 upgrade — progress

This file tracks the work done against `Contri 2.0.txt` (12 phases). It is separate from `REDESIGN_PROGRESS.md`, which covers the earlier visual redesign.

## Phase 0 — Repository audit (summary)

| Area | State |
| --- | --- |
| Routing | Next.js 15 App Router: landing, auth (login, signup, forgot password), dashboard, trip wizard, trip workspace (9 tabs), Wrapped, join, achievements, fun zone, notifications, profile, ~45 API routes. |
| Money engine (`src/lib/calculations/`) | Fully working. Integer paise, six split methods, deterministic rounding, balance engine, debt simplifier (greedy + exact search for ≤10), budget engine. |
| Store (`src/lib/store.ts`) | Local JSON store (`data/db.json`) with transaction rollback. Supabase adapter exists but stays off without keys. |
| Auth | Cookie sessions with scrypt hashes, demo mode. Google button shows an honest note. Forgot password sends no email. |
| Quick Contri | Parser covered English + Hinglish, single/multiple payers, examples. Extended in this pass (below). |
| Receipts | File name attach only. **No OCR, no image storage** (Phase 6 missing). |
| Budgets | Trip budget only. Daily, category and personal budgets not built (Phase 8 partial). |
| Social | Games, achievements, chat exist. Comments/reactions on expenses, timeline photos and Wrapped photos not built (Phase 9 partial). |
| PWA | Manifest, icons, service worker exist. Offline queue not built (Phase 10 missing). |
| Supabase runtime | Migration `0001_init.sql` ready, not applied. Needs keys (Phase 7 blocked). |
| Advanced (Phase 11) | Trip kitty, multi-currency expenses, recurring expenses, trip templates: not built. |
| Tests | Vitest unit tests + `scripts/smoke.mjs` API smoke test. |

## Completed in this pass

### Phase 4 — Financial correctness additions (done)
- **Explain my balance**: `explainMemberBalance` in `src/lib/services/expense-extras.service.ts`. Shows expense shares, amounts paid, confirmed settlements sent/received, pending payments separately, final net. Included in `TripDetail.myExplanation` and `GET /api/trips/[tripId]/balances`. UI: “Explain my balance” button in the Balances tab.
- **Duplicate expense warning**: `findPossibleDuplicates` compares trip, amount, payer set, date and title. `ExpensePreview.duplicateOf` drives a warning banner in Add Expense. The expense can still be saved (warning only).
- **Expense audit history**: new `expenseAudits` records for created, updated and deleted expenses with actor, timestamp, optional edit reason and changed fields (old → new values). Shown in the expense detail modal. Add Expense has an optional “Reason for this edit” field when editing.
- **Expense disputes**: `expenseDisputes` records with question/correction, replies and resolution. API: `GET/POST /api/expenses/[expenseId]/disputes`, `PATCH /api/expenses/[expenseId]/disputes/[disputeId]`. Disputes never change balances. UI section in the expense detail modal.
- **Who Should Pay Next**: `suggestPayerForExpense` simulates a hypothetical expense on the server, recalculates balances and the payment plan for each candidate payer, and recommends one. API: `POST /api/trips/[tripId]/suggest-payer`. UI card in the Balances tab. It never creates an expense, payment or activity.

### Phase 5 — Quick Contri 2.0 (done, receipts/voice limits noted)
- Parser (`src/lib/quick-contri/parser.ts`): multiple payers with “each” (total = per-person × payers), exact `payerAllocations`, relative dates (yesterday, today, N days ago, last weekday, Hinglish “aaj”/“kal” with a warning for ambiguous “kal”), selected participants, ambiguity detection for repeated first names (warns, never guesses), confidence level (high/medium/low), `unresolved` fields list.
- **WhatsApp/chat import**: `parseWhatsAppImport` splits pasted messages into separate drafts. UI panel in the Quick Contri tab shows each draft (raw message, amount, payer, participants, date, confidence, warnings, duplicate risk through the normal preview) with individual review or bulk save of selected drafts.
- **Voice Contri**: microphone button already existed; transcript lands in the editable textarea before parsing, and manual typing remains the fallback when speech recognition is not available.
- Example phrases updated with multiple payers, relative dates and selected participants.

### Phase 8 — Ask Contri (done, budgets partial)
- `src/lib/ask-contri.ts`: deterministic Q&A using the existing calculation/analytics code. Answers category spending, who paid the most, why do I owe <name>, budget remaining with a daily allowance estimate, biggest expense, most expensive day, my spending, total spending, and “can we afford ₹X?”. No number is invented.
- API: `POST /api/trips/[tripId]/ask` (trip access checked).
- UI: “Ask Contri” card in the Analytics tab with example questions.
- Daily remaining allowance uses the trip end date when present; all forecasts are labelled as estimates.

### Phase 2 / 3 improvements (partial)
- Landing hero now has five interactive stages: Receipt → Breakdown → Balances → Plan → Square, using consistent seeded Goa numbers.
- Quick Contri landing section is now a working playground: type your own English/Hinglish expense, edit the four sample participant names, see the parsed fields, warnings, confidence and equal-split + payment plan. It runs in the browser and saves nothing.
- Before/after debt simplification visual from a fixed sample ledger (9 IOUs → 2 payments).
- Mobile bottom navigation updated to Home | Trips | Add | Activity | Profile. Quick Actions sheet lists only supported actions (Add expense, Quick Contri, Record payment, New trip, Add member); the unsupported “Scan a receipt” shortcut was removed.
- Add Expense: numeric keyboard on amount, live server preview, duplicate warning, edit reason, Quick Contri import and multi-payer mapping from parsed allocations.

### Tests
- `tests/unit/phase4-5.test.ts` (15 tests): parser 2.0, WhatsApp import, duplicates, audit trail, balance explanation, payer suggestion, disputes, Ask Contri.
- `npm run lint` passes; `npm test` passes (7 files, 74 tests); `npm run build` passes.

## Not done / next phases

- **Phase 1**: audit legacy utility classes again on remaining screens (Games, Achievements, Chat, Members, Fun Zone, Notifications, Profile, Join, error/not-found).
- **Phase 3**: full Add Expense progressive-disclosure layout, TripWizard redesign, dashboard notification centre, favourite groups, archived/upcoming sections (partly via filters).
- **Phase 6**: receipt capture/OCR/private storage. Not built. Needs an OCR provider + private storage. Manual receipt file-name attach exists only.
- **Phase 7**: runtime Supabase auth/storage/realtime, email verification/recovery, guest claiming. Blocked on Supabase keys. Migration `0001_init.sql` already contains the tables/policies.
- **Phase 8**: daily, category and personal budget editing + live progress bars & 50/75/90/100% alerts implemented (`src/app/api/trips/[tripId]/budgets/route.ts`, `src/components/trips/BudgetsSection.tsx`, `src/components/trips/AnalyticsTab.tsx`). Cross-trip insights remain pending.
- **Phase 9**: expense comments & emoji reactions implemented (`src/app/api/expenses/[expenseId]/comments/route.ts`, `src/components/trips/ExpenseCommentsSection.tsx`, `src/components/trips/ExpensesTab.tsx`). Trip timeline photos, favourite groups, and Wrapped 2.0 PDF/stories remain pending.
- **Phase 10**: offline expense drafts queue (`localStorage`), automatic sync on reconnect, manual "Sync now" button, and last-synced timestamp implemented (`src/lib/client/offline-queue.ts`, `src/components/trips/AddExpenseModal.tsx`, `src/components/layout/AppShell.tsx`).
- **Phase 11**: 1-tap Trip Templates (`Weekend Goa`, `Mountain Road Trip`, `Flatmates Monthly`, `Dinner & Drinks`) implemented in `src/app/(app)/trips/new/TripWizard.tsx`. Trip Kitty, multi-currency trips, and recurring expenses remain pending.
- **Phase 12**: browser E2E tests and screenshot checks across breakpoints/themes. Server-side and unit checks were run; browser QA was not done in this pass.
- **Smoke test**: not re-run (it writes to the data store; `data/db.json` holds real user data).

## Review fixes pass (after 7.8/10 review)
- Landing hero and page title now use the same message: "Split expenses. Not friendships." Description names Hinglish and UPI. Hero stats are user-facing (Any way · Exact to the paisa · No sign-up to try).
- Quick Contri playground moved directly after the hero, before the problem section. Navigation order still reaches How it works, Settle up and FAQ.
- Copy fixes: "Nobody remembers who paid for the cab". The "fewest payments" claim is now used only where the exact search applies (≤10 non-zero balances); general text says "fewer payments".
- Dashboard: quick action row (Add expense · Quick Contri · Settle up) sits with the money summary at the top. Money totals (receive, owe, pending) stay first.
- `src/lib/supabase/db-adapter.ts`: item assignments now use `splitEqual` from the split engine. The remainder is shared, so item allocations always sum to the item amount (for example, ₹100 ÷ 3 gives ₹33.34 + ₹33.33 + ₹33.33).
- README updated to match the code: test count, conditional Supabase adapter, known limits.
- Not done: ESLint/formatter setup; splitting `src/app/page.tsx` into section components; query-level repositories and atomic SQL transactions; optimistic concurrency messages; realtime sync. These need separate work.

## Environment

No new environment variables were added. Supabase variables remain optional; see `.env.example`. Ask Contri, Quick Contri and the Phase 4 APIs work in local mode with no keys.
