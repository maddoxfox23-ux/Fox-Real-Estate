# step-checker — phase-2

## Goal
Produce a PASS/FAIL verdict for Phase 2 by statically reviewing all Phase 2 artifacts against the spec, the shared interface, and cross-account isolation.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-2.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\phase-2-interface.md (authoritative contract)
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- Completion JSONs: C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\{database-dev,backend-dev,frontend-dev}-phase-2.json (read `artifacts` + `deviations`)
- Every artifact listed in those JSONs, plus .claude/tasks/completed/api-contract.md

## Checklist (each item: pass / fail with file:line evidence)
DB
1. Migration `supabase/migrations/20261209000001_phase2_tenants_leases.sql` is idempotent (enums guarded, tables if not exists, policies dropped before create, constraint additions guarded, extension if not exists). Applied migrations 20261207000001 / 20261208000001 unchanged in intent (not edited for phase 2).
2. RLS enabled on tenants, leases, rent_payments, rent_payment_audit; every policy uses private.user_account_ids()/user_owner_account_ids(); leases + rent_payments delete owners-only; audit select-only; anon revoked.
3. Cross-account integrity: composite FKs (property/tenant/lease, account_id) prevent linking rows across accounts. Security-definer functions have `set search_path = ''` and cannot leak other accounts' data. lease_balances is security invoker.
4. leases_no_overlap EXCLUDE constraint correct (daterange '[]', null end = unbounded, WHERE status <> 'ended'); LS001 trigger correct.
5. lease_balances math matches the interface definitions (check month counting, due-date comparison, period bounds) — trace the pgTAP example by hand.
6. pgTAP file: plan(N) equals the actual number of assertions (count them); tests cover the cross-account cases listed in the database-dev task.
7. src/types/supabase.ts entries match the migration columns/nullability/enums/function.
Backend
8. Every action in the interface exists with matching signature, error strings, revalidation; all call auth(); all scope by active account via getCurrentAccount(); inserts set account_id + created_by; ids validated.
9. DB errors mapped (23P01, LS001, 23503, 42501); no raw DB messages returned; no `any`; lib/validations/* client-safe.
10. Zod: dollars->cents conversion correct (rounding, rejects bad input), period_month normalization to YYYY-MM-01, end>=start refine. Likely tsc issues in Zod v4 usage flagged.
11. `.eq()` on rpc("lease_balances") typed correctly against src/types/supabase.ts.
Frontend
12. Every import from @/actions/* and @/lib/validations/* resolves to an actually exported name with compatible types (this was built in parallel — check carefully, prop types vs action signatures, LeaseListItem/RentSummary/LeaseBalance shapes, field names monthly_rent/security_deposit/amount/period_month).
13. No "use client" file imports @/actions/* or @/lib/supabase/server; no `any`; Next 15 params/searchParams awaited as Promises.
14. No Date.now()/new Date() in server-component render; base-ui Select usage follows property-form pattern; components/ui additions compile-plausible.
15. Owner-only controls gated on role; accessible forms (labels, aria-invalid, aria-describedby, role=alert); required screens all present; nav links; dashboard rent summary + property card occupancy.
General
16. No file written outside its agent's scope; no .env* touched; no new dependencies (check package.json unchanged for phase 2 if possible).
17. Acceptance: overlap rejected with clear message end-to-end (DB 23P01 -> action message -> form shows it); recording a payment revalidates lease and dashboard.

You may not have a shell. If you do, you may run read-only commands (`npx tsc --noEmit`, `npm run lint`) and report output; otherwise state clearly that nothing was compiled.

## Outputs
`C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-2.json`:
```json
{ "agent": "step-checker", "phase": "phase-2", "round": 0, "verdict": "PASS"|"FAIL",
  "compiler_verified": false,
  "blocking": [{ "id": "B1", "owner": "database-dev|backend-dev|frontend-dev", "file": "...", "line": 0, "issue": "...", "fix": "..." }],
  "non_blocking": [{ "owner": "...", "file": "...", "issue": "..." }],
  "checklist": { "1": "pass|fail: evidence", "...": "..." } }
```
Blocking = would fail tsc/lint/build, breaks isolation/security, violates the interface such that a feature fails, or acceptance criterion fails.

## File Scope
Read-only, except the single output JSON above.

## Verification
JSON exists, is valid, has verdict and every checklist id 1-17.
