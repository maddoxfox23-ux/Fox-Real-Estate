# Phase 6 — Speed-up & Cleanup (6A) + Admin Console (6B)

## Executive summary
1. **6A** checks everything built in Phases 1-5 and makes the site faster. It measures first, then makes small changes, each one easy to undo. Pages must look and behave exactly the same as before.
2. **6B** adds an admin area at `/admin`, modeled on Microsoft Dynamics 365 "Settings". From there you can manage roles, settings, extra fields, and list and form layouts without touching code.
3. The admin area never runs raw SQL and never changes database tables from the browser. Everything it saves goes into settings tables that the database already protects, through checked server actions.
4. Order: 6A goes first on a tagged clean starting point. 6B design and its new database tables can overlap with 6A, because they use different files. A lock list stops the two tracks from editing the same file.
5. 6B ships in four parts that each work on their own: 6B-1 shell, roles and audit log; 6B-2 settings hub; 6B-3 custom fields; 6B-4 views, forms and menus. You approve each part before the next one starts.
6. Before work starts I need you to decide who counts as an admin and how much of 6B-3/6B-4 goes into this release. The open decisions are listed at the end.

## Goal
Make the existing app measurably faster and tidier with zero visible change. Then give signed-in owners and admins a safe, Dynamics-style console for configuring the app from inside the app.

## Non-goals
- No new features in 6A. No redesigns, no renamed routes, no changed wording, and no data changes.
- No raw SQL editor, table designer, or schema editing in the browser. No service-role key in the browser.
- No multi-currency, no workflow engine, no plugin or script hosting, and no Dynamics "solutions" import/export.
- No changes to the Stripe, Resend, or cron logic beyond the read-only health checks.

## Working environment (applies to every task)
- Project: `C:\dev\Claude Real Rstate` (outside OneDrive). On this machine npm runs as `npm.cmd` because PowerShell blocks `npm.ps1`.
- Agents have no shell. The **main session** runs every command. **You** apply SQL by pasting migration files into the Supabase SQL Editor.
- Standing rules: no `any`; no raw SQL outside `supabase/migrations/`; never edit migrations that are already applied (add a new idempotent one instead); hand-update `src/types/supabase.ts`; nobody reads or writes `.env*`; ask before adding any library or tool, including one-off `npx` tools.

---

## TRACK 6A — Performance & cleanup audit (zero behavior change)

### Rules
1. **Measure first.** The main session records `completed/baseline-metrics.json` on the tagged commit `phase6-baseline` before anyone changes anything.
2. **Every change is behavior-neutral and can be undone on its own.** One idea per commit, and each commit message references its `CHANGELOG-6.md` entry.
3. **No database changes that alter data.** Only additive indexes, plus faster RLS helper functions with identical results (for example, wrapping `auth`/helper calls in `(select ...)`). Never delete applied migrations. Unused ones are only listed.
4. **Regression gate after every batch:** `tsc`, `lint`, and `build` must be clean, pgTAP tests 00-07 must pass, and route-by-route before/after snapshots must match.
5. Anything that might change behavior, such as caching a page that shows signed URLs, goes on a "proposed, not done" list for you to decide.

### What gets audited
| Area | What we look for | How it's measured | Who fixes |
|---|---|---|---|
| Bundle size | First-load JS per route, heavy client imports, unused dependencies, files and exports | `npm.cmd run build` route table (bundle analyzer / knip only if you approve) | frontend-dev / backend-dev |
| Duplicate code | Repeated helpers, formatters, fetch patterns | Auditor review | owner of the file |
| Server vs client boundary | `"use client"` placed higher in the tree than needed; client files that pull in server code | grep + build output | frontend-dev |
| Data fetching | Waterfalls (queries run one after another when they could run together, e.g. `getCurrentAccount` repeated), N+1 follow-up queries in list actions | Code review + route timings | backend-dev |
| Caching / revalidation | Repeated `getCurrentAccount`/`auth()` per request (React `cache()`), over-broad `revalidatePath` | Request timings | backend-dev |
| Images / fonts | `next/image` sizes and priority on /stays, font loading via `next/font` | Build + snapshot | frontend-dev |
| Loading / streaming | Missing `loading.tsx` / Suspense on slow pages (only where no visible change, else "proposed") | TTFB | frontend-dev |
| DB indexes | Unindexed foreign keys, hot filters (`account_id`, dates, `status`, `hold_expires_at`, `email_sends` due) | Supabase dashboard Performance Advisor + Query Performance; `explain analyze` pasted by you | database-dev |
| RLS cost | `private.user_account_ids()` called per row instead of once per query | Advisor "auth_rls_initplan" warnings | database-dev |
| Slow RPCs | `lease_balances`, `booking_balances`, report functions | `explain analyze` timings | database-dev |
| Middleware | Matcher breadth, work done per request | Code review + TTFB | backend-dev |
| Dev vs production | Cold dev start, first compile, production build time | `Measure-Command` | main session |
| Hygiene | tsc/lint warnings, `console.log` leftovers, debug or scratch files, stale build output (`.next`), the old OneDrive/Desktop copy of the project (listed only; you decide) | grep + listing | owner of the file |

### What the main session runs (baseline, then after each batch)
```powershell
git tag phase6-baseline
Measure-Command { npx.cmd tsc --noEmit }          # record errors + seconds
npm.cmd run lint                                   # errors / warnings count
Measure-Command { npm.cmd run build }              # save route table (First Load JS)
npm.cmd run start                                  # then: curl.exe -s -o NUL -w "%{time_starttransfer}" per public route x5 (median)
supabase test db                                   # pgTAP 00-07 (or you paste them per current practice)
```
Snapshots: the main session saves the HTML text of public routes (`/`, `/stays`, `/stays/<slug>`). For signed-in routes, use your 15-route screenshot checklist or Playwright if you approve it (open decision 6). The before/after check diffs visible text and layout.

### 6A done when
- `completed/perf-report-6a.md` shows before/after numbers per metric and lists every change with its revert command.
- All gates are green and no route snapshot differs.
- Every Supabase Performance Advisor warning is either fixed or explained.

---

## TRACK 6B — Admin console (Dynamics 365 as the model)

### Dynamics concepts mapped to this app
| Dynamics 365 | Here | Stored as |
|---|---|---|
| Settings / Advanced settings | `/admin`, a separate layout and menu reached from a gear icon in the user menu (hidden if you have no access) | route group `app/(admin)/admin/*` |
| Security roles (CRUD per entity) | Owner, Manager, Bookkeeper, Viewer + custom roles; create/read/update/delete per entity | `account_roles`, `role_permissions`, `account_members.role_id` |
| System Administrator | Platform admin (you); can see the health page and all-account settings | `private.platform_admins(user_id)` |
| Entities | Properties, Tenants, Leases, Bookings, Expenses (a fixed list) | enum `admin_entity` |
| Customizations: fields | Custom fields: label, type, required, visible, read-only, help text | `custom_field_defs` + `custom_values jsonb` column on each entity |
| Option sets / picklists | Choice fields with editable options (archive, never delete) | `custom_field_defs.options jsonb` |
| Views | Saved list views: columns, order, default filter/sort, per role, one default | `saved_views` |
| Forms | Section and field order, hide/show per role | `form_layouts` |
| Sitemap | Sidebar items: order, hide, rename | `nav_settings` |
| Business rules | Lite version: "required when field X = value", "show when", "default value" (declarative, no code) | `field_rules` (6B-4, optional) |
| Feature flags / System settings | One Settings hub: hold minutes, owner notifications, retention months, `stays_indexable`, email schedules, cancellation defaults, flags | existing `booking_settings` + new `feature_flags` |
| Auditing | Who changed what and when, with old/new values | `audit_log` (append-only) |
| Environments / health | Read-only status: last Stripe event, last cron runs, failed emails, DB reachable, which keys are configured (yes/no only, never values) | `job_runs` + existing tables |

### How "table settings" are edited safely
1. Settings live in **metadata tables**. Every row has `account_id`, RLS through `private.user_account_ids()`, and writes allowed only when `private.has_permission(account, 'admin', 'update')` is true.
2. The UI calls **server actions only**. Each action checks Clerk `auth()`, then the active account, then the permission (server-side), validates input with Zod, writes with the user's RLS client, and records an `audit_log` row.
3. **Custom fields never create real columns.** Values go into a `custom_values jsonb` column, which is added once by a reviewed migration. A DB check enforces a JSON object under 16 KB. The server builds Zod from the field definitions and rejects unknown keys and wrong types.
4. **Types:** `src/types/supabase.ts` gets the new tables, and `custom_values` is typed as a validated `Record<string, CustomValue>`, never `any`.

**What the UI will NOT do, and why:** no raw SQL (one typo or injection could read or destroy every account's data); no DDL such as create/alter/drop table or column (that bypasses migrations, tests and types, and could break RLS for every account); no service-role key in the browser (it skips all security); no editing RLS policies or roles' SQL (only role *permissions*, which existing policies read). Real schema changes still go through database-dev, a migration, and your SQL Editor paste.

### Sign-in gating
- `/admin` is already protected by middleware (signed-in users only). The `app/(admin)/layout.tsx` server layout also calls `requireAdmin()`, which asks the database (`private.is_platform_admin()` / `has_permission(...,'admin',...)`). Every admin action repeats the check. Nothing the browser sends (cookies, Clerk public metadata, hidden fields) is trusted as proof of a role.
- Platform admins are added only by a migration or a SQL Editor insert that you run. No UI can make someone a platform admin.
- Optional step-up: Clerk re-verification (asks for the password again if the last sign-in is more than 10 minutes old) before role or permission changes.

### Security roles without breaking today's RLS
- Today the roles are owner and member. Default roles reproduce that exactly: Owner = everything; Member = what members can do now. Existing members are mapped to these roles, so behavior is identical on day one.
- New enforcement is added as **RESTRICTIVE** RLS policies that call `has_permission`. They can only narrow access, never widen it, and existing permissive policies stay untouched. `has_permission` is `stable security definer` with `set search_path=''` and is called as `(select ...)` so it is cached once per query.

### Sub-phases (each ships on its own; full loop each: database-dev → backend-dev + frontend-dev → step-checker)
| Part | Contents | Size |
|---|---|---|
| **6B-1** Shell + roles + audit | Admin layout and menu, `requireAdmin`, roles and permissions UI, member role assignment, `audit_log` triggers on key tables + an audit viewer (filter by user, entity, date) | L |
| **6B-2** Settings hub | One page for all existing settings + `feature_flags` + health page (`job_runs` written by the cron routes) | M |
| **6B-3** Custom fields | Definitions UI (text, number, date, yes/no, choice, money in cents); fields shown on forms and detail pages of the 5 entities; CSV export includes them | L |
| **6B-4** Views / forms / nav | Column picker and reorder, saved views, form sections, sidebar customization, optional business-rules-lite | L-XL |

---

## Agents: tasks, ownership, done-checklists
| Agent | 6A tasks | 6B tasks | Owns (writes) | Inputs | Outputs |
|---|---|---|---|---|---|
| **senior-manager** | Writes task files, the lock list, and CHANGELOG-6; runs the gates; dispatches fixes | Task files per sub-phase; checks the contract; writes summaries | `.claude/tasks/**` | this spec, completed JSONs | `active/*-6x.md`, `completed/phase-6x-summary.md`, `CHANGELOG-6.md` |
| **perf-auditor** (role played by **step-checker**, read-only) | Reads the whole repo + baseline, writes ranked findings with the owning agent, estimated gain, and risk | Perf review of metadata-driven pages (6B-3/4) | `completed/perf-findings-6a.json` only | baseline-metrics.json, code | ranked findings |
| **database-dev** | Index migration, RLS initplan rewrites (same results), RPC tuning; pgTAP proves identical results | Migrations for roles, permissions, audit, flags, job_runs, custom fields, views, forms, nav; pgTAP isolation + escalation tests; types | `supabase/**`, `src/types/` | findings, spec | `supabase/migrations/<ts>_phase6a_perf.sql`, `<ts>_phase6b1_admin.sql` ..., `supabase/tests/08-*.sql`+ |
| **backend-dev** | Parallelize queries, `cache()` per-request helpers, trim middleware, fix N+1s, remove unused server code | `requireAdmin`, admin actions, permission checks, dynamic Zod for custom fields, job_runs writes, contract update | `actions/`, `app/api/`, `middleware.ts`, `lib/supabase/server.ts`, `lib/validations/`, `lib/auth/` (new, needs approval) | findings, types | code + `api-contract.md` "Phase 6" sections |
| **frontend-dev** | Push client boundaries down, next/image + fonts, remove dead components and styles, dedupe UI helpers | `/admin` shell, roles, audit, settings, fields, views, forms UI; custom fields rendered in existing forms | `app/(pages)/`, `app/(public)/`, `app/(admin)/` (new, needs approval), `components/`, `lib/hooks`, `lib/stores`, `lib/utils` | contract, findings | pages/components |
| **step-checker** | Gate per batch (below) | Gate per sub-phase (below) | `completed/step-checker-6x.json` | checklist | PASS/FAIL |

**Done checklist (every implementation agent, every task):** only files in its scope were touched; no `any`; no new library; no `.env*` access; `tsc`/lint requested and reported clean by the main session; completion JSON written; 6A: the change is listed in CHANGELOG-6 with before/after numbers and its revert; 6B: the contract is updated (backend) and new pgTAP tests are written (database).

## Order, parallel work, conflict avoidance (recommended: baseline tag + lock list)
1. Tag `phase6-baseline`, then capture metrics (main session).
2. In parallel: the perf-auditor writes findings **and** database-dev drafts the 6B-1 migration. These touch different files.
3. 6A fixes: database-dev → backend-dev + frontend-dev in parallel (6A files only) → step-checker gate → tag `phase6a-done`.
4. 6B-1 → gate → your sign-off → 6B-2 → 6B-3 → 6B-4.

**Lock list:** these files belong to 6A until `phase6a-done`; 6B may not edit them before then: `middleware.ts`, `app/(pages)/layout.tsx`, the sidebar/nav component, `lib/supabase/server.ts`, `actions/accounts.ts`, `next.config.ts`, `package.json`, `src/types/supabase.ts` (6B adds its types after the tag). Before each wave, the senior-manager compares every completion JSON's `artifacts` against this list and stops the wave if two agents claim the same file.

## Communication protocol
- **Task in:** `.claude/tasks/active/<agent>-6x.md` (Goal / Inputs / Outputs / File Scope / Verification). It is always passed as an absolute path.
- **Done out:** `.claude/tasks/completed/<agent>-6x.json` with a fixed schema:
  `{ agent, phase, task, status: "DONE"|"BLOCKED"|"FAILED", artifacts:[{path, action:"created"|"modified"|"deleted"}], behavior_change: boolean, commands_for_main_session:[string], metrics:{before?, after?}, revert:string, questions_for_owner:[string], notes:string }`
- `completed/baseline-metrics.json`: `{ commit, captured_at, tsc:{errors,seconds}, lint:{errors,warnings}, build:{seconds, routes:[{route, kind, first_load_kb}]}, dev:{cold_start_s, first_compile_ms}, ttfb_ms:{route: median}, db:[{query, mean_ms, calls}], advisors:{warning_counts}, deps:{count, unused:[]} }`
- `completed/CHANGELOG-6.md`: one line per commit: id | track | agent | files | why | measured effect | revert command.
- `api-contract.md`: new sections "Phase 6A changes (signatures unchanged)" and "Phase 6B-n: admin" (actions, permission errors, types).
- **An agent must stop and ask (status BLOCKED) when:** a fix could change what users see or when; a new library or tool is needed; a migration would change or delete data or edit an applied file; a file outside its scope or on the lock list is needed; RLS would widen; anything touches keys or `.env*`.

## What step-checker verifies at each gate
| Gate | Checks |
|---|---|
| 6A batch | Diff shows no changes to wording or markup on snapshot routes; numbers measured, not guessed; each commit revertible; tsc/lint/build/pgTAP 00-07 green; no new deps; indexes are `if not exists`; RLS rewrites return identical rows (tests) |
| 6B-1 | Non-admin gets 403/redirect on every `/admin` route and action; role and permission writes need admin; a member cannot raise their own role; cross-account isolation pgTAP on every new table; audit rows can't be updated or deleted by anyone; default roles reproduce current access (tests 00-07 unchanged and passing) |
| 6B-2 | Settings saves are validated and audited; health page shows only yes/no for keys; no secret values in output |
| 6B-3 | Unknown or invalid custom keys rejected server- and DB-side; JSON size limit; fields isolated per account; CSV formula guard applies to custom values |
| 6B-4 | Views can't include columns the role cannot read; layouts never bypass required fields; list pages within 10% of 6A TTFB |
| All | grep: `"use client"` files never import `actions/`, `lib/supabase/server`, `lib/supabase/admin`, `lib/stripe` |

## Definition of done (overall)
6A merged with a perf report and zero snapshot diffs. 6B-1 and 6B-2 shipped and signed off by you. 6B-3 and 6B-4 either shipped or explicitly deferred by you. All gates green, all completion JSONs present, phase summaries written.

## Success metrics
| Metric | Target | Measured by |
|---|---|---|
| Shared first-load JS | down ≥10%, or a written reason why it is already lean | build route table |
| Median TTFB on /dashboard, /bookings, /reports | down ≥20% | curl x5 against `npm.cmd run start` |
| Production build time | not slower | Measure-Command |
| Advisor warnings (initplan, unindexed FK) | 0 or explained | Supabase dashboard |
| tsc / lint | 0 errors, 0 warnings | main session |
| Visual/behavior change from 6A | none | snapshot diff |
| Admin escalation tests | 100% pass | pgTAP 08+ |

## Your approvals (gates)
1. Approve this plan + open decisions. 2. Approve the 6A findings list before fixes start. 3. Accept the 6A report (and click through the screenshot checklist). 4. Paste each migration into the SQL Editor. 5. Sign off on each 6B sub-phase after a short walkthrough.

## Your setup steps
- Paste migrations in the order given, then tell the main session so it can re-run the tests.
- Open Supabase dashboard → Advisors → Performance and Query Performance, and paste the results (or screenshots) when asked.
- Add yourself as platform admin with the one-line SQL insert we will give you (your Clerk user id).
- Optional: in Clerk, turn on re-verification if you choose step-up sign-in.

## Open decisions for you
1. **Who counts as an admin?** Recommended: only you as platform admin, plus account Owners get the account-level console.
2. **Store roles in our database or in Clerk Organizations?** Recommended: our database, because RLS can check it directly. Clerk Organizations would mean a migration of how accounts work.
3. **Custom fields per account or shared by all accounts?** Recommended: per account.
4. **Scope of this release:** 6B-1 + 6B-2 only (recommended), or also 6B-3, or all four.
5. **New folders `app/(admin)/` and `lib/auth/`:** approve adding them to the directory map in CLAUDE.md.
6. **Optional tools (ask-first):** bundle analyzer, `knip` (unused code), Playwright (automatic screenshots). Without them we use build output, grep, and your manual checklist.
7. **Step-up re-verification:** on or off.
8. **Old project copy on OneDrive/Desktop:** keep, archive, or delete (you do it; we only list it).

## Sizing
6A: M (about 2-3 working sessions). 6B-1: L. 6B-2: M. 6B-3: L. 6B-4: L-XL.

## Risks and mitigations
| Risk | Mitigation |
|---|---|
| Privilege escalation (a user grants themselves admin) | Platform admin only through SQL; role changes need `admin.update`; you cannot edit your own role; pgTAP escalation tests; audit log |
| Breaking tenant isolation | Every new table has `account_id` + RLS + composite FKs; isolation tests per table |
| Breaking existing RLS or tests | New checks are RESTRICTIVE only; default roles mirror today; tests 00-07 must stay green unchanged |
| A "neutral" perf change alters behavior (e.g. caching stale signed URLs) | Snapshot diffs; caching changes default to "proposed"; per-commit revert |
| Metadata-driven UI is slower | Definitions loaded once per request with `cache()`; JSONB size cap; perf review at 6B-3/4; 10% TTFB budget |
| 6A and 6B edit the same file | Baseline tag + lock list + artifact overlap check before each wave |
| Custom-field values bypass validation | Server Zod built from definitions + DB JSON-object and size check; formula guard in CSV |
| Secrets leak via health page | Shows only configured: yes/no; step-checker grep |


---

## Owner decisions (approved)
Recorded after the owner approved the plan and chose the recommendations.
1. **Who is an admin:** the owner only, as the single platform admin (added by a SQL insert the owner runs).
2. **Where roles live:** our database (`account_roles`, `role_permissions`), not Clerk Organizations.
3. **Custom fields:** per account, not shared across accounts.
4. **Release scope:** 6A plus 6B-1 and 6B-2 only. 6B-3 and 6B-4 stay planned but wait for a separate go-ahead.
5. **New folders approved:** `app/(admin)/` (frontend-dev) and `lib/auth/` (backend-dev); added to CLAUDE.md.
6. **Optional tools:** none approved yet. Each (bundle analyzer, knip, Playwright) needs a separate yes.
7. **Step-up:** require re-entering the password before role or permission changes.
8. **Old copies:** the owner deletes the old OneDrive copy and the stray Desktop folder by hand.
9. **Types file:** `src/types/supabase.ts` may be hand-updated until it can be regenerated; CLAUDE.md updated to say so.
10. **Gate before 6B starts:** `phase6a-done` tag. Database-dev may draft the first 6B migration in parallel with 6A (different files).

**Update:** the owner gave the go-ahead for 6B-3 (custom fields) and for all 6A extras. 6B-4 still waits for a separate yes.
**Update:** the owner gave the go-ahead for 6B-4 (views, forms, menu). Business-rules-lite (optional) is left out.
