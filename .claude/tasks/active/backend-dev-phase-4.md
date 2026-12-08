# backend-dev — phase-4

## Goal
Implement the Phase 4 Zod schemas/shared helpers, server actions (expense categories, expenses, receipt upload/remove, reports), the CSV + receipt route handlers and the upload body-size config exactly as specified in the shared interface, and append a Phase 4 section to the API contract.

## Inputs (read first)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-4-interface.md  (AUTHORITATIVE: names, signatures, types, error strings, routes, CSV format, revalidation)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-4.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-4.json (deviations!)
- C:\Users\maddo\Desktop\Claude Real Rstate\src\types\supabase.ts (updated for phase 4)
- C:\Users\maddo\Desktop\Claude Real Rstate\supabase\migrations\20261211000001_phase4_expenses_reports.sql
- Patterns to copy: actions/booking-payments.ts, actions/bookings.ts, actions/payments.ts, actions/accounts.ts (getCurrentAccount), actions/properties.ts, lib/validations/{money,booking,booking-payment,result}.ts, lib/supabase/server.ts, middleware.ts, next.config.ts

## Outputs
1. NEW `lib/validations/expense.ts` and NEW `lib/validations/report.ts` — every export in the interface, client-safe (no server imports; type-only import of Tables). `resolvePeriod` and `parseExpenseFilters` pure (UTC math via Date.UTC only; no `new Date()` of local strings, no Date.now()).
   - Zod v4: in transforms use `ctx.issues.push({ code: "custom", message, input })` like money.ts; keep `z.input` types so a form can pass raw strings (property_id may be "portfolio"/""/null).
2. NEW `lib/reports/csv.ts` — `CsvRaw`, `CsvCell`, `centsToDecimal`, `moneyCell`, `guardCell`, `toCsv` per interface (integer math for cents; BOM; CRLF; RFC 4180 quoting; guard = + - @ \t \r on string cells only).
3. NEW `actions/expense-categories.ts`, `actions/expenses.ts`, `actions/reports.ts` — all actions in the interface.
   - Money: dollars -> cents ONLY via expenseFormSchema, exactly once; store `amount_cents: v.amount`.
   - uploadReceipt: full server-side validation (instanceof File, size, MIME allow-list, magic-byte sniff of the first bytes via `await file.arrayBuffer()`), filename sanitising, path `${accountId}/${expenseId}/${safeName}`, `supabase.storage.from("receipts").upload(path, bytes, { contentType, upsert: true })`, then DB update, cleanup rules per interface. Never trust the client filename or type alone.
   - Reports: `.rpc("report_property_pnl", { p_from, p_to }).eq("account_id", acc)` (+ `.eq("property_id", id)` for P&L). If the hand-written rpc typing makes `.eq()` awkward, follow whatever pattern Phase 3 used for `.rpc("booking_month_stats", ...).eq(...)`; no `any`. Category names via a follow-up `.from("expense_categories").select("id,name").in("id", ids)`.
   - Error mapping per interface (23503, 23505, 23514, EX001, 42501); log raw errors server-side only.
4. NEW route handlers: `app/api/expenses/[id]/receipt/route.ts`, `app/api/reports/expenses/route.ts`, `app/api/reports/pnl/route.ts`, `app/api/reports/portfolio/route.ts` (GET; Next 15: `context.params` is a Promise; `export const dynamic = "force-dynamic"`; auth first; call the actions; CSV via lib/reports/csv; headers per interface; receipt route = 302 to `createSignedUrl(path, 60)`).
5. EDIT `next.config.ts`: add `experimental: { serverActions: { bodySizeLimit: "6mb" } }` only (chosen option: server action + raised limit; document in api-contract).
6. EDIT `actions/properties.ts`: deleteProperty 23503 message -> "This property has leases, bookings or expenses. Delete them first." (no other changes).
7. CHECK `middleware.ts` matcher covers `/api/(.*)`. Edit only if it does not (record either way in notes).
8. EDIT `.claude/tasks/completed/api-contract.md`: APPEND "# Phase 4: expenses & reports" (conventions, schemas, actions, route handlers, CSV format + injection guard, upload limits, error strings, the totals invariant). Update the deleteProperty line. Do not rewrite other sections.
9. Completion JSON `C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\backend-dev-phase-4.json`:
   `{ "agent": "backend-dev", "phase": "phase-4", "status": "DONE"|"FAILED", "artifacts": [paths], "compiler_verified": false, "deviations": [], "notes": [] }`

NOTE: frontend-dev builds the UI IN PARALLEL against the interface file. Any deviation breaks it — if unavoidable, record it precisely in `deviations`.

## File Scope (may write ONLY these)
- lib/validations/expense.ts (new), lib/validations/report.ts (new), lib/reports/csv.ts (new), lib/validations/money.ts (additive only, if needed)
- actions/expense-categories.ts (new), actions/expenses.ts (new), actions/reports.ts (new), actions/properties.ts (one message)
- app/api/expenses/[id]/receipt/route.ts, app/api/reports/expenses/route.ts, app/api/reports/pnl/route.ts, app/api/reports/portfolio/route.ts (new)
- next.config.ts (bodySizeLimit only), middleware.ts (matcher only, only if needed)
- .claude/tasks/completed/api-contract.md, .claude/tasks/completed/backend-dev-phase-4.json
Do NOT touch app/(pages)/, components/, lib/format.ts, lib/supabase/, supabase/, src/types/, any .env*. No service-role key. No new npm packages. No git commits. If you lack a shell, say so; never claim tsc/lint/build passed.

## Verification
- All listed files exist; every name in the interface's validation, actions, csv and route sections is exported/implemented with the stated signature.
- Every action and route handler calls `auth()` first; actions scope by `.eq("account_id", current.data.id)`; inserts set account_id + created_by.
- No `any`; no raw `error.message` returned; lib/validations/* and lib/reports/csv.ts have no server imports.
- grep: "Only an account owner can delete expenses", "This category is used by expenses. Archive it instead.", "Receipts must be 5 MB or smaller", "The file does not look like a valid PDF or image" in actions; `bodySizeLimit` in next.config.ts; `guardCell` used for every user-text CSV cell; no `SERVICE_ROLE` anywhere.
- Completion JSON written.
