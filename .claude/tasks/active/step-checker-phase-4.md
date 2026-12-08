# step-checker — phase-4

## Goal
Produce a PASS/FAIL verdict for Phase 4 by statically reviewing all Phase 4 artifacts against the spec, the shared interface, cross-account isolation, storage policies, upload validation and the CSV injection guard.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-4.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-4-interface.md (authoritative contract)
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- Completion JSONs: C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\{database-dev,backend-dev,frontend-dev}-phase-4.json (read `artifacts` + `deviations`)
- Every artifact listed in those JSONs, plus .claude/tasks/completed/api-contract.md, next.config.ts, middleware.ts
- Reference: supabase/migrations/20261210000001_phase3_bookings.sql (applied pattern — must be unchanged)

## Checklist (each item: pass / fail with file:line evidence)
DB
1. `20261211000001_phase4_expenses_reports.sql` idempotent (tables if not exists, guarded constraints, indexes if not exists, policies dropped before create incl. storage.objects, bucket `on conflict`, seed `where not exists`); earlier migrations not edited for phase 4.
2. RLS enabled on expense_categories, expenses, expense_audit; policies via private.user_account_ids()/user_owner_account_ids(); standard categories (account_id null) readable but not insertable/updatable/deletable by users; custom category update/delete owners-only; expense delete owners-only; audit select-only; anon revoked; insert checks created_by.
3. Isolation: composite FK (property_id, account_id) with null allowed for portfolio-wide; EX001 trigger blocks other-account categories; security-definer trigger functions have `set search_path = ''`; report functions SECURITY INVOKER; receipt_path scope check.
4. STORAGE: bucket private, 5 MB, 4 mime types; the 4 `receipts_*_members` policies restrict by first path segment against the user's accounts (text compare, no uuid cast that could error); insert/update also require the second segment to be an expense of that account; no anon/public access; nothing grants cross-account read. Reason through: user in A cannot read/write/delete `<B>/...`; a path with fewer segments is rejected.
5. Report math: hand-trace the interface worked example through `report_property_pnl` and `report_expense_categories` (no row multiplication from joins; refunds subtract; cancelled bookings' payments still count; portfolio-wide expenses appear with property_id null).
6. pgTAP `04_phase4_expenses_reports.test.sql`: plan(N) equals actual assertion count; covers the cases listed in the database-dev task.
7. src/types/supabase.ts entries match migration columns/nullability/functions.
Backend
8. Every action in the interface exists with matching signature, error strings, revalidation; all call auth(); all scope by active account; inserts set account_id + created_by; ids validated; listExpenseCategories filters to standard + active account only.
9. MONEY: dollars -> cents exactly once (schema only); "1,250.50" -> 125050. Zod v4 transform/refine usage plausible for tsc; `.rpc(...).eq(...)` typing plausible.
10. UPLOAD: server-side File check, size <= 5 MB and > 0, MIME allow-list, magic-byte sniff, filename sanitised (no path traversal, no `/`), path `<account>/<expense>/<file>` built from server-trusted ids; old object removed on replace; cleanup on DB failure; removeReceipt/deleteExpense remove objects; signed URL TTL short (60s) and created server-side; `bodySizeLimit: "6mb"` in next.config.ts under experimental.serverActions; no service-role key anywhere.
11. CSV: RFC 4180 quoting, CRLF, BOM; formula guard applied to EVERY user-text cell (= + - @ tab CR); money cells numeric and unguarded; route handlers authenticate, go through RLS-scoped actions, set Content-Type/Content-Disposition/no-store; filename header safe; middleware matcher covers /api.
12. Reports: resolvePeriod correct for months (28-31 days, Feb leap years), years, prev/next across year boundary, invalid -> current UTC month; totals invariant `totals.netCents = sum(property net) - portfolioWideExpenseCents`; dashboard month + YTD ranges correct.
Frontend
13. Every import from @/actions/* and @/lib/validations/* resolves to an actually exported name with compatible types (built in parallel — check ExpenseListItem, ExpenseCategoryItem, PropertyPnl, PortfolioReport, IncomeExpenseSummary, ReportPeriod shapes and schema field names property_id/category_id/amount/expense_date/vendor/notes).
14. Forms submit RAW values (no double conversion); upload via FormData field "file"; failure path shows "Expense saved, but the receipt was not uploaded: ..." and goes to edit page.
15. No "use client" file imports @/actions/* or @/lib/supabase/server; no `any`; Next 15 params/searchParams awaited; no Date.now()/new Date() in server render; base-ui Select pattern matches existing forms; components/ui additions compile-plausible.
16. Screens present: expenses list with property/category/date filters + total + Export CSV + receipt links; new/edit with receipt view/replace/remove and inline add-category; categories page with owner-gated archive/delete; reports page with tabs, period picker, property picker, P&L + portfolio tables, CSS bars, export links; dashboard Income vs expenses card (this month + YTD); nav Expenses + Reports. Accessibility: labels, table headers, profit/loss not color-only, bars aria-hidden.
General
17. No file written outside its agent's scope; no .env* touched; no new dependencies; no shadcn CLI artifacts.

You may not have a shell. If you do, you may run read-only commands (`npx tsc --noEmit`, `npm run lint`) and report output; otherwise state clearly that nothing was compiled.

## Outputs
`C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-4.json`:
```json
{ "agent": "step-checker", "phase": "phase-4", "round": 0, "verdict": "PASS"|"FAIL",
  "compiler_verified": false,
  "blocking": [{ "id": "B1", "owner": "database-dev|backend-dev|frontend-dev", "file": "...", "line": 0, "issue": "...", "fix": "..." }],
  "non_blocking": [{ "owner": "...", "file": "...", "issue": "..." }],
  "checklist": { "1": "pass|fail: evidence", "...": "..." } }
```
Blocking = would fail tsc/lint/build, breaks isolation/security, violates the interface such that a feature fails, or an acceptance criterion fails. If you cannot write files, return the exact JSON in your final message instead. (Later rounds: the round number is given in the dispatch prompt; overwrite the file.)

## File Scope
Read-only, except the single output JSON above.

## Verification
JSON exists (or is returned verbatim), is valid, has verdict and every checklist id 1-17.
