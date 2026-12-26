# Contri — Design System

Design direction: **modern travel editorial meets social fintech**.

A trip journal, a wallet and a group chat in one. Warm paper surfaces, a single deep forest green, one signature lime accent, and printed-ticket details (perforated passes, mono receipt figures, passport stamps). Financial information stays calm and exact; personality lives in the margins.

## Brand direction

- Promise: *"Enjoy the trip. We'll handle the awkward money part."*
- Voice: a financially responsible friend who understands the group chat. Short sentences. Clear numbers. Restrained humour. No corporate jargon, no forced slang, no exclamation-mark spam.
- Never use humour in a serious financial error. Never rely on colour alone for money direction — always pair with a word (You'll receive / You owe / Gets back / Owes), a sign, or an icon.
- Contri tracks who owes whom. It does not hold or move money, and no UI may suggest otherwise.

## Colour tokens

All tokens are CSS variables in `src/app/globals.css`. Light is the primary theme; dark is a designed low-light companion (`.dark` on `<html>`), not an inversion.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--surface` | `#F7F6F2` | `#10140F` | Page canvas |
| `--surface-2` | `#FFFFFF` | `#171C17` | Primary surfaces, cards |
| `--surface-3` | `#EDECE7` | `#212822` | Inputs, wells, secondary fills |
| `--line` | `#DFE2DA` | `#2C352D` | Hairline borders |
| `--fg` | `#191B19` | `#F1F3EC` | Primary text |
| `--muted` | `#656A63` | `#9AA398` | Secondary text, metadata |
| `--forest` | `#164B36` | `#2F7A5B` | Brand, primary buttons, active nav |
| `--lime` | `#D4F568` | `#D4F568` | Signature accent — used sparingly |
| `--lime-text` | `#2F5A1C` | `#D4F568` | Lime text on light surfaces (contrast) |
| `--positive` | `#168453` | `#5FC99A` | Money to receive |
| `--negative` | `#C6523C` | `#EE8A76` | Money to pay |
| `--warning` | `#8A5A12` | `#E6B45A` | Pending, budget alerts |

Distribution target: ~80% neutral surfaces, ~15% brand, ~5% expressive accents. Legacy utility names (`brand-purple`, `brand-blue`, `brand-pink`, `brand-coral`, `brand-amber`) are mapped onto these semantic variables so old components stay on-palette.

Financial semantics are separate from decorative colours. Pending payments use warning tone plus a clock icon and the word "pending". Confirmed balances use positive/negative tones.

## Typography

Loaded with `next/font` in `src/app/layout.tsx`:

- **Bricolage Grotesque** (`--font-display`) — headings, money amounts, brand wordmark.
- **Geist** (`--font-geist`) — body and UI.
- **Geist Mono** (`--font-geist-mono`) — receipt lines, ticket codes, stamps, micro metadata.

Scale:

| Role | Size / weight |
| --- | --- |
| Landing headline | 42–66px, 600, tight tracking |
| Page title | 28–40px, 600 |
| Section heading | 20–24px, 600 |
| Card title | 16–18px, 600 |
| Money (hero) | 40–50px, 600, tabular |
| Money (row) | 15–17px, 600, tabular |
| Body | 14–15px, 400, 1.55–1.65 line height |
| Metadata | 11–13px, 400–500 |
| Eyebrow label | 11px, 600, tracking 0.09em, uppercase (sparingly) |

Class `.num` applies tabular lining numerals to every financial value. Indian currency formatting comes from `formatMoney` in `src/lib/calculations/money.ts` — never format money by hand.

## Spacing and layout

- 4px base, 8px rhythm. Common gaps: 8, 12, 16, 20, 24, 32, 48, 64px.
- Page margins: 16px mobile, 24px tablet, 32px desktop.
- App content max width: 1152px. App rail: 236px expanded, 72px collapsed.
- Trip workspace uses a 172px contextual rail on desktop and a sticky chip bar on mobile.

## Borders, radius and depth

- Radius scale: 6px (small controls), 10px (buttons/inputs/rail items), 14–16px (cards/sheets), 999px (avatars, toggles).
- Prefer thin 1px borders, tonal fills and whitespace over shadows.
- Elevation is reserved for dialogs, bottom sheets, menus and toasts (`.shadow-pop`).
- Legacy arbitrary radii are normalised in `globals.css` so older components follow the scale.

## Signature motifs

Used consistently, never everywhere:

1. **Ticket pass** (`.ticket`) — perforated edges on the landing hero and settlement summary.
2. **Receipt figures** — dotted leaders and mono tabular amounts for bills.
3. **Passport stamp** (`.stamp`) — status marks: "Trip pass", "4 payments", "Settled".
4. **Route rule** (`.route-line`) — dotted separators that suggest a route.
5. **Paper grain** (`.grain`) — near-invisible texture on hero surfaces only.

No glow blobs, no purple-blue gradients, no glass cards, no sparkle icons, no emoji-based navigation.

## Components

All primitives live in `src/components/ui/primitives.tsx` and cover: Button, Card, Badge, Sticker/stamp, Input, Textarea, Select, Label, FieldError, Toggle, Avatar, AvatarStack, Progress, RingProgress, Skeleton, EmptyState, Counter, Modal (dialog on desktop, bottom sheet on mobile), ConfirmDialog, Segmented, SectionTitle, Spinner.

Conventions:

- Buttons: `primary` (forest), `accent` (lime, one per view), `outline`, `ghost`, `soft`, `coral` (destructive), `dark`. Min height 36px; primary actions 40–48px. Press feedback `active:scale-[0.98]` over 150ms.
- Every interactive element has hover, focus-visible (2px `--focus` outline), pressed, disabled and (where relevant) loading state.
- Dialogs: `role="dialog"`, `aria-modal`, Escape to close, focus moves into the dialog and returns on close, Tab is trapped, background scroll locked.
- Money direction always shows a word plus an icon: `ArrowDownLeft` + "You'll receive", `ArrowUpRight` + "You owe", `CheckCircle2` + "All square".
- Pending and confirmed settlements are visually distinct: pending uses warning tone, clock icon, and explicit "waiting for confirmation" copy; confirmed balances never include pending amounts.

## Navigation and IA

- **App shell**: desktop rail with grouped destinations (Trips, In the group, You), New trip primary action, theme toggle and account. Mobile: top bar + 5-slot bottom navigation (Trips, Fun, centre Quick Actions, Awards, You). Quick Actions sheet links every create flow plus notifications and log out.
- **Dashboard**: editorial financial summary (You'll receive / You owe / Waiting for confirmation), travel calendar, trip postcards, recent activity.
- **Trip workspace**: compact cover header with trip identity + personal position strip. Desktop contextual rail: Overview, Expenses, Balances, Settle up + More (Members, Chat, Analytics, Games, Achievements, Wrapped). Mobile: sticky primary chip bar (Overview, Expenses, Balances, Settle up) + More sheet. Add expense stays one tap away: rail button, floating button on mobile, and inside Expenses.
- **Landing**: interactive three-stage trip pass (Bills → Plan → Square) built on the real seeded Goa trip numbers.

## Iconography

- lucide-react only, 1.75–2px stroke, sizes 14/16/18/20px, optical alignment with text.
- No emojis as interface icons. User content (trip emoji, category emoji, member emoji, avatars) keeps emojis because they are part of the trip's personality.
- Payment methods use a neutral card icon with a text label rather than brand emojis.

## Motion

- Press: 100–150ms. Hover: 120–180ms. Tabs/sheets: 180–250ms. Landing stage transitions: 160–200ms with a light stagger.
- Easing: `cubic-bezier(0.22, 1, 0.36, 1)`; springs only on sheet entry.
- Motion clarifies cause and effect (plan rows appearing, confirmation stamp, counter changes). No continuous decorative animation, no scroll-triggered animation on every section.
- `prefers-reduced-motion` disables all animation and transitions.

## Accessibility

- Target WCAG 2.2 AA. Light mode is designed for contrast first; dark mode uses lighter accents.
- Semantic landmarks (`header`, `nav`, `main`, `aside`, `footer`), skip links in the shell and landing, one `h1` per screen.
- Form fields always have labels, `aria-invalid` on errors, errors use `role="alert"`.
- Chart and progress summaries carry text alternatives (`role="progressbar"`, `aria-valuenow`; budget bar uses `role="img"` with a label).
- Touch targets are at least 40px, mostly 44px+ on mobile. Bottom nav and sheets respect safe-area insets.
- Status is never colour-only.
- Tables use captions and scoped headers.

## Responsive conventions

- Mobile-first. Test widths: 320, 375, 390, 430, 768, 1024, 1280, 1440.
- No `overflow-x: hidden` to hide layout mistakes; long names and amounts truncate or wrap intentionally, tables scroll inside their own container.
- Bottom sheets on mobile, centred dialogs on desktop.
- Numbers never wrap mid-value; long lists stay in a single column on phones.

## Brand voice — quick rules

Do:
- "Everyone's square." · "Waiting for Rahul to confirm." · "₹2,450 left in the trip budget." · "One last thing before the memories take over." · "Type it like you'd text it."

Avoid:
- Corporate jargon, forced Gen Z slang, emoji spam, exclamation marks in financial errors, claims of payment processing, fake counts or testimonials.
