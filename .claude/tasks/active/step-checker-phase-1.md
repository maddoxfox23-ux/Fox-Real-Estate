# step-checker — phase-1

## Goal
Verify Phase 1 deliverables against the phase spec and produce a PASS/FAIL verdict with blocking findings attributed to the responsible agent.

## Context
None of the implementation agents had a shell, so NO compiler/lint/build has been run. If you have a shell, run the commands below. If you do not, perform a careful static review instead and mark each command check `"NOT RUN"`. Read-only: never edit project files. Never read `.env*`.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\phase-1.md
- C:\Users\maddo\Desktop\Claude Real Rstate\CLAUDE.md
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\active\database-dev-phase-1.md, backend-dev-phase-1.md, frontend-dev-phase-1.md (task specs)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\database-dev-phase-1.json, backend-dev-phase-1.json, frontend-dev-phase-1.json (artifact lists — review every artifact)
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\api-contract.md
- Existing primitives in C:\Users\maddo\Desktop\Claude Real Rstate\components\ui\ and installed package typings in node_modules (zod v4, react-hook-form, @hookform/resolvers, @clerk/nextjs v7, @base-ui/react, @supabase/supabase-js) to confirm API usage.

## Checklist
1. Commands (if shell): `npx tsc --noEmit`, `npm run lint`, `npm run build` (a build failure caused only by missing env vars is non-blocking). Do NOT run any `supabase` CLI command.
2. Static type review (always): imports resolve to real files/exports; types used match `src/types/supabase.ts`; Zod v4 APIs used correctly (e.g. `z.email()`, `z.uuid()`, `ctx.issues.push` shape in transforms/superRefine, `z.flattenError`); `useForm` generics + `zodResolver` compatible with @hookform/resolvers v7 and Zod v4 input/output types; base-ui component props match the files in components/ui (no `asChild`); Clerk v7 exports used actually exist in node_modules/@clerk/nextjs; Next 15 `params` awaited.
3. DB: every table has RLS enabled; policies use `private.user_account_ids()` / owner variant / `auth.jwt() ->> 'sub'`; no `auth.uid()` / `auth.users`; security definer functions set `search_path = ''`; no insert path lets a user create rows in another account; `bootstrap_account` and `accept_invite` cannot be abused (e.g. accept requires a pending token). SQL is syntactically plausible Postgres (check carefully — it has never been executed). Hand-written types match migration columns/nullability/enums/function args.
4. Cross-account isolation (acceptance criterion): pgTAP file `supabase/tests/00_rls_isolation.test.sql` covers: two users in different accounts cannot see each other's properties; a member sees their account's properties; a non-member sees none. Plan count matches the number of assertions.
5. Security: no `SUPABASE_SERVICE_ROLE_KEY` or secret env vars referenced anywhere except env.example; no `"use client"` file imports `@/actions/*` or `@/lib/supabase/*`; no `any` in TS files; every file in `actions/` begins with `"use server"` and exports only async functions.
6. Scope: each agent wrote only within its File Scope (compare artifact lists to task specs); no `app/api/` routes; no files outside the spec.
7. Spec coverage: Clerk sign-in/up + middleware + ClerkProvider; accounts/memberships/invites/properties; Zod schemas; actions for bootstrap/invites/property CRUD; dashboard with cards, totals, count by type, empty + loading states; add/edit forms with inline errors.

## Severity
- **Blocking**: a definite type error, runtime crash, SQL syntax error, RLS/security hole, missing acceptance item, or rule violation (any, secrets, client importing actions).
- **Non-blocking**: style, UX gaps, things that are only risky.
Verdict = `"FAIL"` if any blocking finding exists, else `"PASS"`. If commands were NOT RUN, verdict may still be PASS on static review but set `"compiler_verified": false`.

## Output (File Scope: only this file)
`C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-1.json`:
```json
{ "agent": "step-checker", "phase": "phase-1", "verdict": "PASS" | "FAIL", "compiler_verified": true | false,
  "checks": { "tsc": "pass|fail|NOT RUN", "lint": "...", "build": "...", "rls": "pass|fail", "isolation_tests": "pass|fail", "security": "pass|fail", "scope": "pass|fail", "spec_coverage": "pass|fail" },
  "blocking": [ { "id": "B1", "agent": "database-dev|backend-dev|frontend-dev", "file": "<path>", "line": 0, "problem": "...", "fix": "..." } ],
  "non_blocking": [ { "agent": "...", "file": "...", "note": "..." } ] }
```

## Verification
The JSON file exists, is valid JSON, and every blocking item names exactly one responsible agent, a file and a concrete fix.
