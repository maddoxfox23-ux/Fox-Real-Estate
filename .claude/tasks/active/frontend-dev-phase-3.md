# frontend-dev — phase-3

## Goal
Build the Phase 3 screens (bookings list, add/edit booking, booking detail with payments, per-property month calendar, dashboard bookings summary, property-card calendar link, nav link) against the shared interface.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-3-interface.md  (AUTHORITATIVE: routes, action names/signatures, types, schema field names, error strings)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-3.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (updated by database-dev for phase 3)
- Patterns to copy closely: components/leases/lease-form.tsx (RHF + zodResolver + base-ui Select via Controller + `items` + submit RAW values), components/payments/{payment-form,payment-history,delete-payment-button}.tsx, components/leases/{lease-status-badge,lease-balance,delete-lease-button}.tsx, components/ui/{form-field,error-card}.tsx, components/dashboard/rent-summary.tsx, components/properties/property-card.tsx, components/nav/app-nav.tsx, app/(pages)/leases/** pages, app/(pages)/dashboard/page.tsx, lib/format.ts (formatCents, formatDate, formatMonth), lib/validations/money.ts (dollarsToCents — client-safe)

NOTE: backend-dev is writing `actions/bookings.ts`, `actions/booking-payments.ts`, `lib/validations/booking.ts`, `lib/validations/booking-payment.ts` IN PARALLEL. They may not exist yet. Import them exactly as named in the interface; do not create or edit them.

## Outputs
Pages (server components; fetch via actions; pass server actions to client components as props):
- `app/(pages)/bookings/page.tsx` (`searchParams` Promise; `view`)
- `app/(pages)/bookings/new/page.tsx` (`propertyId`, `checkIn` prefill; validate shape: uuid-ish / `^\d{4}-\d{2}-\d{2}$`)
- `app/(pages)/bookings/[id]/page.tsx`
- `app/(pages)/bookings/[id]/edit/page.tsx`
- `app/(pages)/properties/[id]/calendar/page.tsx` (`params` + `searchParams` Promises; `month`)
- EDIT `app/(pages)/dashboard/page.tsx`: add `getBookingSummary()` to the Promise.all and render the bookings summary; keep everything else.
Components (names flexible within components/bookings/ etc.):
- `components/bookings/booking-form.tsx` (create + edit; requirements in interface "BookingForm requirements")
- `components/bookings/booking-status-badge.tsx`, `components/bookings/delete-booking-button.tsx` (owners only), `components/bookings/booking-view-tabs.tsx`, `components/bookings/booking-calendar.tsx` (can be a server component — no client state needed; links only)
- `components/booking-payments/booking-payment-form.tsx` (create + edit; kind Select + method Select; paid_on default computed on the client inside an effect/event, not during server render), `components/booking-payments/booking-payment-history.tsx`, `components/booking-payments/delete-booking-payment-button.tsx`
- `components/dashboard/bookings-summary.tsx` (name the component `BookingsSummaryCard` to avoid clashing with the `BookingSummary` type)
- EDIT `components/properties/property-card.tsx`: for `short_term_rental`, a "View calendar" link to `/properties/<id>/calendar`; keep Phase 2 occupancy behaviour.
- EDIT `components/nav/app-nav.tsx`: add "Bookings" (/bookings).
- If a primitive is missing, hand-add under components/ui/ in the existing style. DO NOT run `shadcn init` / `shadcn add`.

Requirements:
- MONEY: forms submit raw input (getValues()) — never the Zod-parsed output (cents). Preview math is display-only.
- Calendar: plain Tailwind CSS grid (`grid grid-cols-7`), no new libraries; booked state conveyed by text + pattern/border, not color alone; every day cell has an accessible name; today has `aria-current="date"`; prev/next month links with accessible labels; leading blank cells `aria-hidden`.
- Accessible forms (labels, aria-invalid, aria-describedby, role="alert"), map server fieldErrors to fields, show action errors verbatim, toasts via sonner as existing code does.
- Owner-only controls via `getCurrentAccount()` role.
- Empty + error states on every list/detail page (ErrorCard).
- Strict base-ui Select typing: follow lease-form's Controller pattern exactly (`items`, `value ?? null`, `onValueChange`).
- No `any`; no `@/actions/*` or `@/lib/supabase/server` imports in "use client" files; type-only imports from `@/lib/validations/*` fine (value imports of client-safe schemas/helpers like `bookingFormSchema`, `nightsBetween`, `dollarsToCents` are fine too).
- No `Date.now()`/`new Date()` in server-component render bodies (today comes from actions: `PropertyCalendar.today`).
- Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\frontend-dev-phase-3.json`:
  `{ "agent": "frontend-dev", "phase": "phase-3", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- app/(pages)/bookings/**, app/(pages)/properties/[id]/calendar/**, app/(pages)/dashboard/page.tsx
- components/bookings/**, components/booking-payments/**, components/dashboard/bookings-summary.tsx, components/properties/property-card.tsx, components/nav/app-nav.tsx, components/ui/** (new primitives only)
- lib/format.ts (additive only, if a helper is needed)
- .claude/tasks/completed/frontend-dev-phase-3.json
Do NOT touch actions/, lib/validations/, lib/supabase/, middleware.ts, supabase/, src/types/, any .env*. No new npm packages. No git commits. If you lack a shell, say so; never claim tsc/lint/build passed.

## Verification
- All listed routes exist as page.tsx; nav contains /bookings; property-card links to /calendar for short_term_rental.
- Every import from `@/actions/*` and `@/lib/validations/*` matches a name in phase-3-interface.md.
- No "use client" file imports `@/actions/` or `@/lib/supabase/server`; no `any`; no Date.now()/new Date() in server render bodies.
- booking-form and booking-payment-form submit raw values (grep `getValues`).
- Completion JSON written.
