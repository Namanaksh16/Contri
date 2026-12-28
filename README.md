# Contri — Good trips. Bad decisions. Clear accounts.

A Gen Z group-expense splitter for trips: track who paid, split any way, see fewer payments that settle everyone, then wrap the trip up with analytics, achievements and mini-games.

Built with **Next.js 15 (App Router) + TypeScript + Tailwind CSS v4**. Money is always stored and calculated as **integer minor units (paise)** — never floats.

## Quick start

```bash
npm install
npm run dev            # http://127.0.0.1:3000
```

If port 3000 is in use, run `npx next dev -H 127.0.0.1 -p 3001`.

Open the landing page and click **Try a Demo** — no account or keys needed.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on `127.0.0.1:3000` |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | TypeScript check (`tsc --noEmit`). ESLint is not set up yet. |
| `npm test` | Vitest unit tests (74 tests) |
| `npm run smoke` | End-to-end API smoke test — needs a **running** server on `127.0.0.1:3100` (`SMOKE_BASE` overrides). Start one with `npx next start -H 127.0.0.1 -p 3100`. |

## Data: local mode vs Supabase

The app currently runs in **local mode**: an in-process JSON store at `data/db.json` with cookie sessions (scrypt-hashed passwords, HttpOnly cookie). `data/` is created on first write and is git-ignored. This makes the app work with zero credentials.

The Supabase/Postgres schema for production is in [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql): tables (profiles, trips, trip_members, invitations, expenses, payers, splits, items, settlements, budgets, activities, notifications, comments, reactions, achievements, XP, games, wrapped, storage buckets…), cross-trip consistency triggers, derived views (`member_balances`, `category_spending`, `budget_utilization`…) and row-level security policies. Apply it with `supabase db push` once you link a project.

`.env.example` lists the Supabase variables. The code includes a conditional Supabase adapter (`src/lib/supabase/db-adapter.ts`); without keys, the local JSON store is the source of truth.

## Demo mode

**Try a Demo** creates a private sandbox user ("Aryan") with four seeded trips. Reset it from the dashboard ("Reset demo data").

| Trip | State | What to look at |
| --- | --- | --- |
| Goa Gone Wild 🌴 | Active, ₹35,000 of ₹50,000 budget | 5 friends, Aryan is owed ₹13,000, 4 transfers settle everyone, 70% budget used |
| Manali Madness 🏔️ | Settled | All balances zero, 100% settled |
| The Broke Backpackers 🎒 | Upcoming (Jaipur) | Budget planning |
| Friday Night Dinner 🍕 | Active | Item-wise split, percentage split, multiple payers, one pending and one confirmed partial settlement |

## What's inside

- **Landing page** — hero, animated "who owes whom" preview, features, FAQ, demo CTA. No fake user counts or reviews.
- **Auth** — email + password sign up / sign in, demo session, forgot-password screen.
- **Dashboard** — total trips, active trips, pending amounts, personal spending, trip cards, quick create.
- **4-step trip wizard** — name/vibe/dates, budget, members, review. Members without accounts can be added as guests.
- **Trip workspace** — Overview, Expenses (add/edit/delete/duplicate, search, filters), Balances, Settle Up, Members, Analytics (category donut, daily spend, members, insights), Games and Achievements.
- **Add Expense** — six split methods: equal, exact amounts, percentage, shares, item-wise, personal. Multiple payers, receipt flag, private-everyone vs private-me visibility, live server-side preview.
- **Quick Contri ⚡** — plain-English / Hinglish parser ("Rahul ne 2000 dinner ke diye") that fills an editable expense preview. Nothing is saved until you confirm.
- **Settle Up** — simplified transfer plan (greedy + exact search for ≤10 non-zero members), record payment as pending, receiver (or trip manager for a guest) confirms or rejects, reminders.
- **Balances** — net per member, paid/share, pending settlements kept separate from confirmed balances.
- **Analytics & Wrapped** — plain-English insights, charts, PDF-ready Trip Wrapped story with squad awards.
- **Games** — 8 mini-games in the Games tab; game points never change balances.
- **Achievements & XP** — badges awarded from real activity, levels from Rookie to CEO of Hisab Kitab.
- **Exports** — CSV trip export, printable Wrapped.
- **PWA** — web manifest, SVG icons and a simple service worker in `public/`.

## Financial engine

Code lives in `src/lib/calculations/` and is pure (no I/O):

- `money.ts` — parsing, formatting, currency metadata.
- `split-engine.ts` — all six split methods. Shares are allocated in minor units with deterministic remainder distribution, so the sum of shares always equals the expense amount exactly. Percentages use basis points; percentages must total exactly 100%.
- `balance-engine.ts` — net = paid − share + confirmed settlements sent − confirmed settlements received. Pending settlements are shown separately and never change confirmed balances. Private expenses are excluded from shared totals.
- `debt-simplifier.ts` — greedy simplification by default; for up to 10 non-zero members an exact search finds the minimum number of transfers. Reports `beforeCount`, `afterCount`, `savedCount`, and never claims greedy is always minimal.
- `budget-engine.ts` — trip budget usage and 50/75/90/100% alerts.

All financial math is authoritative on the server: API routes compute previews, balances and settlement plans; the client only displays them.

## Verification

```bash
npx tsc --noEmit        # clean
npx vitest run          # 74 unit tests pass (covers all 15 spec cases)
npx next build          # production build passes
node scripts/smoke.mjs  # 51 runtime checks pass against a server on :3100
```

The smoke test covers demo seeding, demo math (Goa ₹35,000, Aryan +₹13,000, 4 transfers, 70% budget; Manali ₹78,000 settled), rounding of ₹1,000 ÷ 3, idempotency keys, zero-sum invariant, percent validation, private expenses, pending vs confirmed settlements, preview API, Quick Contri parsing, analytics, Wrapped, CSV export, games, achievements, signup, wizard trip creation with guest members, and 401 for unauthenticated API calls.

## Contri 2.0 upgrade (partial)

See [`UPGRADE_2.0_PROGRESS.md`](UPGRADE_2.0_PROGRESS.md) for the audit and the full checklist. Added in this upgrade:

- **Explain my balance** — itemised shares, payments, pending items and final net (Balances tab).
- **Duplicate expense warning** — preview checks trip, amount, payer, date and title; it warns but never blocks.
- **Expense history** — audit trail of created, edited and deleted expenses with actor, reason and old → new values.
- **Questions and corrections** — per-expense disputes with replies and resolution; they never change balances.
- **Who should pay next?** — server-side hypothetical payer suggestion with projected balances.
- **Quick Contri 2.0** — multiple payers with “each”, relative dates, selected participants, ambiguity warnings, confidence, pasted-chat import and voice transcript before parsing.
- **Ask Contri** — deterministic trip Q&A in the Analytics tab. Every number comes from the saved records.
- **Landing** — five-stage trip pass, working Quick Contri playground with editable sample participants placed right after the hero, before/after debt simplification visual.

New tests: `tests/unit/phase4-5.test.ts`. README test counts above are from an earlier pass; the suite now has 74 tests.

## Not included / known limits

- **Supabase is not connected at runtime.** The adapter and SQL migration exist, but stay off without keys. Auth, RLS, Storage, Realtime and the Google OAuth button (shows an honest note) need your Supabase project keys.
- **Forgot-password** is a screen only — no reset email is sent.
- **No receipt OCR or photo upload.** Receipts attach a file name only.
- **Email invitations** are not implemented; trips join by invite code or QR.
- **Mini-games** are local single-device / pass-and-play. They do not use realtime multiplayer rooms.
- **UI was not reviewed in a browser** by automated visual tests; only API + build + the manual check during development.
- **No ESLint or formatter config.** `npm run lint` only runs the TypeScript check.

## Project layout

```
src/app/                  App Router pages and API routes
src/components/           UI components (layout, trips, auth, ui primitives)
src/lib/calculations/     Pure financial engine
src/lib/services/         Trip, expense, settlement, achievement, activity logic
src/lib/quick-contri/     Natural-language expense parser
src/lib/store.ts          Local JSON store + transaction wrapper
tests/unit/               Vitest tests
scripts/smoke.mjs         End-to-end API smoke test
supabase/migrations/      Postgres schema, RLS and views
public/                   PWA manifest, icons, service worker
```
