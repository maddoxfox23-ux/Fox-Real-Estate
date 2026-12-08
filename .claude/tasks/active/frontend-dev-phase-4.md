# frontend-dev — phase-4

## Goal
Build the Phase 4 screens (expenses list with filters + CSV export, add/edit expense with receipt upload and inline "add category", category management, reports page with P&L and portfolio tabs + exports, dashboard "Income vs expenses" card, nav links) against the shared interface.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-4-interface.md  (AUTHORITATIVE: routes, action names/signatures, types, schema field names, error strings, API routes)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-4.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (updated for phase 4)
- Patterns to copy closely: components/booking-payments/{booking-payment-form,booking-payment-history,delete-booking-payment-button}.tsx, components/bookings/{booking-form,booking-view-tabs,delete-booking-button}.tsx (RHF + zodResolver + base-ui Select via Controller + `items` + submit RAW values), components/ui/{form-field,error-card}.tsx, components/dashboard/{rent-summary,bookings-summary}.tsx, components/nav/app-nav.tsx, app/(pages)/bookings/** pages, app/(pages)/dashboard/page.tsx, lib/format.ts

NOTE: backend-dev is writing `actions/{expenses,expense-categories,reports}.ts`, `lib/validations/{expense,report}.ts`, `lib/reports/csv.ts` and the `app/api/**` routes IN PARALLEL. They may not exist yet. Import exactly as named in the interface; do not create or edit them.

## Outputs
Pages (server components; fetch via actions; pass server actions to client components as props):
- `app/(pages)/expenses/page.tsx` (`searchParams` Promise: property, category, from, to)
- `app/(pages)/expenses/new/page.tsx` (`propertyId` prefill, uuid-shape check)
- `app/(pages)/expenses/[id]/edit/page.tsx`
- `app/(pages)/expenses/categories/page.tsx`
- `app/(pages)/reports/page.tsx` (`tab`, `period`, `propertyId`)
- EDIT `app/(pages)/dashboard/page.tsx`: add `getIncomeExpenseSummary()` to the Promise.all and render the card; keep everything else.
Components:
- `components/expenses/expense-form.tsx` (create + edit; requirements in interface "ExpenseForm requirements")
- `components/expenses/expense-filters.tsx`, `components/expenses/receipt-section.tsx` (view/replace/remove in edit mode), `components/expenses/delete-expense-button.tsx` (owners only)
- `components/expenses/category-manager.tsx` (+ add-category form)
- `components/reports/report-tabs.tsx`, `components/reports/period-picker.tsx`, `components/reports/property-pnl-view.tsx`, `components/reports/portfolio-report-view.tsx`, `components/reports/category-bars.tsx`
- `components/dashboard/income-expense-card.tsx` (component `IncomeExpenseCard`)
- EDIT `components/nav/app-nav.tsx`: add "Expenses" (/expenses) and "Reports" (/reports) before "Account".
- If a primitive is missing, hand-add under components/ui/ in the existing style. DO NOT run `shadcn init` / `shadcn add`.

Requirements:
- MONEY: forms submit raw input (getValues()) — never the Zod-parsed output (cents). Display with formatCents. Edit default amount `(amount_cents / 100).toFixed(2)`.
- Receipt: file input outside RHF, `accept={RECEIPT_ACCEPT}`, client pre-check with `checkReceiptFile` (UX only), then `FormData` with field `"file"` -> `uploadReceipt(id, fd)` prop. Show the 5 MB / type rules as hint text. Links to receipts always go to `/api/expenses/<id>/receipt` (never build storage URLs on the client).
- CSV export buttons are plain `<a href>` links to the `/api/reports/*` routes with the current filters/period (use URLSearchParams; omit empty values).
- Charts: simple CSS bars only (no library); bars `aria-hidden`, numbers as text; profit/loss conveyed with text, not color alone.
- Accessible forms (labels, aria-invalid, aria-describedby, role="alert"), map server fieldErrors to fields, show action errors verbatim, toasts via sonner as existing code does. Tables have `<caption>` or aria-label and `scope="col"` headers.
- Owner-only controls via `getCurrentAccount()` role (delete expense, archive/delete category).
- Empty + error states on every list/detail page (ErrorCard).
- Strict base-ui Select typing: follow booking-payment-form's Controller pattern exactly (`items`, `value ?? null`, `onValueChange`).
- No `any`; no `@/actions/*` or `@/lib/supabase/server` imports in "use client" files; value imports of client-safe `@/lib/validations/*` helpers are fine. Do not import `@/lib/reports/csv` in client files (not needed).
- No `Date.now()`/`new Date()` in server-component render bodies (period comes from the action result `period`). The period picker client component may compute nothing date-based at render; it only edits the value it is given.
- Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\frontend-dev-phase-4.json`:
  `{ "agent": "frontend-dev", "phase": "phase-4", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

## File Scope (may write ONLY these)
- app/(pages)/expenses/**, app/(pages)/reports/**, app/(pages)/dashboard/page.tsx
- components/expenses/**, components/reports/**, components/dashboard/income-expense-card.tsx, components/nav/app-nav.tsx, components/ui/** (new primitives only)
- lib/format.ts (additive only, if a helper is needed)
- .claude/tasks/completed/frontend-dev-phase-4.json
Do NOT touch actions/, app/api/, lib/validations/, lib/reports/, lib/supabase/, middleware.ts, next.config.ts, supabase/, src/types/, any .env*. No new npm packages. No git commits. If you lack a shell, say so; never claim tsc/lint/build passed.

## Verification
- All listed routes exist as page.tsx; nav contains /expenses and /reports.
- Every import from `@/actions/*` and `@/lib/validations/*` matches a name in phase-4-interface.md.
- No "use client" file imports `@/actions/` or `@/lib/supabase/server`; no `any`; no Date.now()/new Date() in server render bodies.
- expense-form submits raw values (grep `getValues`) and uploads via FormData field "file".
- Export links point to /api/reports/expenses, /api/reports/pnl, /api/reports/portfolio; receipt links to /api/expenses/<id>/receipt.
- Completion JSON written.
