# Phase 4 summary — expenses & reports

Status: implementation complete; step-checker PASS on static review (round 0). Remediation rounds used: 0 of 3.
IMPORTANT: no agent (including the manager) had a shell. `npx tsc --noEmit`, `npm run lint`, `npm run build` and the pgTAP tests have NOT been run. compiler_verified = false. The migration has not been applied anywhere. Step-checker had no write tool; its verdict JSON was transcribed by the manager.

User action: paste `supabase/migrations/20261211000001_phase4_expenses_reports.sql` into the Supabase SQL Editor and run it (re-runnable). Requires Phases 1-3 applied first. It also creates the private `receipts` bucket and its storage policies.

## Agents run
database-dev (x1), backend-dev (x1) + frontend-dev (x1) in parallel against `.claude/tasks/active/phase-4-interface.md`, step-checker (x1, PASS). No file overlaps between agents.

## Decisions
- Standard categories are global rows (account_id null, read-only); custom categories per account (members add; owners archive/delete; FK RESTRICT -> "archive instead").
- Expenses: property_id null = portfolio-wide; composite FK; EX001 trigger blocks other-account categories; audit table + edited_at/edited_by; delete owners-only.
- Receipts: private bucket, path `<account>/<expense>/<file>`, storage policies via private.user_account_ids() on the first path segment (+ expense existence for insert/update). Upload = server action with `experimental.serverActions.bodySizeLimit: "6mb"`; server validates size/MIME/magic bytes. Viewing = `GET /api/expenses/[id]/receipt` -> 302 to a 60s signed URL.
- Reports: cash basis; SQL functions report_property_pnl / report_expense_categories (security invoker); periods "YYYY-MM" or "YYYY"; today = UTC.
- CSV: route handlers under /api/reports/{expenses,pnl,portfolio}; BOM, CRLF, RFC 4180; formula guard on all text cells, money cells unguarded numbers.
- deleteProperty 23503 message now mentions expenses.

## Files written
- database-dev: supabase/migrations/20261211000001_phase4_expenses_reports.sql (NEW), supabase/tests/04_phase4_expenses_reports.test.sql (NEW, plan 82), src/types/supabase.ts (hand-edited)
- backend-dev: lib/validations/{expense,report}.ts, lib/reports/csv.ts, actions/{expense-categories,expenses,reports}.ts, app/api/expenses/[id]/receipt/route.ts, app/api/reports/{expenses,pnl,portfolio}/route.ts (all NEW); next.config.ts (bodySizeLimit), actions/properties.ts (one message), .claude/tasks/completed/api-contract.md (Phase 4 section)
- frontend-dev: app/(pages)/expenses/{page,new/page,[id]/edit/page,categories/page}.tsx, app/(pages)/reports/page.tsx, app/(pages)/dashboard/page.tsx, components/expenses/{expense-form,expense-filters,receipt-section,delete-expense-button,category-manager}.tsx, components/reports/{report-tabs,period-picker,property-pnl-view,portfolio-report-view,category-bars}.tsx, components/dashboard/income-expense-card.tsx, components/nav/app-nav.tsx

## Non-blocking findings to watch
- Any account member can delete receipt objects directly via the Storage API (by design, account-isolated).
- pgTAP storage.objects fixtures are unverified against Supabase defaults.
- Replacing a receipt with an identically named file overwrites before the DB update (no rollback if the update fails).
- Clerk third-party JWT with Supabase Storage is assumed to work like PostgREST; verify on first real upload.
- Expense lists cap at 20,000 rows (paged 1000 at a time).
- "Edited" marker shows UTC date; expense date default uses browser local date.
- tsc risk spots: Zod v4 typing in lib/validations/expense.ts, `.rpc().eq()` chains in actions/reports.ts.
