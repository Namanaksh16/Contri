# Redesign progress

Design direction and rules live in [DESIGN.md](DESIGN.md). This file tracks what shipped and what remains.

## Completed

### Phase 1 — Audit
- Mapped all routes: `/`, `/login`, `/signup`, `/forgot-password`, `/dashboard`, `/trips/new`, `/trips/[tripId]` (9 tabs), `/trips/[tripId]/wrapped`, `/trips/[tripId]/join`, `/achievements`, `/fun-zone`, `/notifications`, `/profile`, plus 40+ API routes.
- Confirmed server-authoritative money engine (`src/lib/calculations/*`), integer paise, 51 unit tests, smoke script.

### Phase 2 — Design system
- New token set (light-first + designed dark) in `src/app/globals.css`.
- Bricolage Grotesque + Geist + Geist Mono via `next/font`.
- Theme system flipped to light-first (`ThemeProvider`, `useTheme`, layout bootstrap script).
- Rebuilt `src/components/ui/primitives.tsx` (Button, Card, Badge, stamp, fields, Toggle, Avatar, AvatarStack, Progress, RingProgress, Skeleton, EmptyState, Counter, accessible Modal/bottom sheet with focus trap, ConfirmDialog, Segmented, SectionTitle, Spinner).
- Recoloured theme data: cover art gradients, member/category colours, wrapped palettes, new app icons.
- `DESIGN.md` written.

### Phase 3 — Shell & navigation
- `AppShell`: paper rail with grouped nav, collapse, theme toggle, mobile top bar, 5-slot thumb nav, Quick Actions sheet with icons (no emoji nav).
- `TripClient`: compact ticket header + personal position strip; desktop contextual rail and mobile sticky primary tabs + More sheet; floating Add expense on mobile and rail button on desktop.

### Phase 4 — Core screens
- Dashboard: editorial financial summary (You'll receive / You owe / Waiting for confirmation, pending kept separate), trips as postcard previews with budget or settlement progress, search + status segments + sort, meaningful empty state, recent activity.
- Overview tab: position hero, budget ring, action bar on icons, settlement preview, activity, location card.
- Expenses tab: transaction feed grouped by day inside one surface, right-aligned amounts with your share and personal impact, compact filter bar, restyled calculator.
- Balances tab: per-member statement list, payment-plan list, table view, clear pending/confirmed wording.
- Settle up tab: restrained settled state, plain-language payment plan list, confirm-received queue, payment history with status text, restyled record/UPI/remind modals.

### Phase 5 — Auth
- `AuthForm`: editorial split layout with trip-pass panel, password visibility, inline errors, honest Google note, clear demo entry.
- Forgot password: matching calmer screen with honest email-delivery note.

### Phase 7 — Landing (started early to lock identity)
- Full rewrite: hero with interactive three-stage trip pass using real seeded Goa numbers (₹35,000, 4 payments), group-chat problem, Quick Contri examples from parser test cases, six split methods as an editorial list, settlement plan, analytics/budget with real Goa category data, Wrapped preview, accurate FAQ, final CTA.

### Verified
- `npm run lint` passes, `npm test` passes (51 tests), `npm run build` passes.
- Browser checks against `next start` on `127.0.0.1:3100` with the local Chromium preview:
  - Landing at 1440, 390 and 320px: no horizontal overflow, fonts loaded (Bricolage Grotesque for headings, Geist for body), light canvas `rgb(247,246,242)`, no console errors.
  - Dark theme check on landing: `html.dark`, canvas `rgb(16,20,15)`, light text.
  - Login at 1440: split layout, page fits one viewport (1000px), no console errors.
- Not browser-checked: dashboard, trip workspace, tabs, modals (signed-in screens). The shared `data/db.json` holds real user data, so the demo flow was not run against it.

## Remaining / next passes

- **Add Expense modal**: amount-first structure already exists and was restyled at the amount hero/segmented controls level; a full step-by-step layout pass (progressive disclosure for item-wise and exact splits, sticky save bar) is not done.
- **Trip wizard**: theme applies, but step layout/illustration and progress design are not redesigned yet.
- **Analytics tab**: charts recoloured to the new palette; chart composition and plain-language insight layout not redesigned yet.
- **Trip Wrapped**: palettes updated; full-screen editorial slide design and share composition not redesigned yet.
- **Games, Achievements, Chat, Members tabs**: inherit tokens/primitives; not individually redesigned. Achievement badges still use emoji-based art.
- **Fun Zone, Notifications, Profile, Join trip, error/not-found pages**: inherit tokens/primitives; not individually redesigned.
- **Visual QA**: browser screenshots at 320/375/390/430/768/1024/1280/1440 in both themes, and a second refinement pass, are not done in this context.
- **Smoke test**: not re-run after the redesign (run with a server on `127.0.0.1:3100`).
