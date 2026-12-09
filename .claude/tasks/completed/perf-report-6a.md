# Phase 6A - Performance report

Baseline: tag `phase6-baseline` (commit 5017df0). After: tag `phase6a-done` (commit f29a981).
Measured on the owner's PC with `npm.cmd run build`. Sizes are "First Load JS" from the Next.js route table (compressed).

## Gates
| Check | Baseline | After 6A |
|---|---|---|
| Type-check errors | 0 | 0 |
| Lint errors / warnings | 0 / 0 | 0 / 0 |
| Production build | passes (51 s) | passes (47 s) |
| Database tests | 00-07 pass | 00-07 pass; 04 re-run after the new indexes passed; 08, 09, 10 added later and pass |

## Page size, before -> after (First Load JS)
| Route | Before | After | Saved |
|---|---|---|---|
| Shared by every page | 197 kB | 185 kB | 12 kB |
| / (landing) | 192 kB | 181 kB | 11 kB |
| /stays | 192 kB | 181 kB | 11 kB |
| /stays/[slug] (public stay page) | 313 kB | 205 kB | 108 kB |
| /sign-in, /sign-up | 192 kB | 180 kB | 12 kB |
| /dashboard, /bookings, /leases, /tenants, calendar | 283 kB | 219 kB | 64 kB |
| /expenses | 402 kB | 280 kB | 122 kB |
| /reports | 306 kB | 282 kB | 24 kB |
| /properties/[id]/listing | 315 kB | 275 kB | 40 kB |
| /properties/[id]/guest-settings | 407 kB | 346 kB | 61 kB |
| /tenants/new | 406 kB | 345 kB | 61 kB |
| /tenants/[id]/edit | 410 kB | 370 kB | 40 kB |
| /expenses/categories | 411 kB | 371 kB | 40 kB |
| /account | 419 kB | 395 kB | 24 kB |
| Other new/edit form pages | 418-426 kB | 394-403 kB | about 24 kB |

## What changed (each is one revertible step; all in commit f29a981 unless noted)
| ID | Change | Why it is safe | Revert |
|---|---|---|---|
| F4a | Moved zod-free constants/helpers (expense filters, stay quote maths) into small modules; old modules re-export them | Same code, same outputs; stops the 95 kB validation library loading on /expenses and the public stay page | revert the commit |
| F1 | Active account worked out from rows already fetched (one query fewer per page) | Same ordering and fallback rule | revert |
| F2 | Per-request cache of the current account (new file `lib/supabase/current-account.ts`); rename uses the uncached version | Cache lives for one request only | revert |
| F10-F13 | Independent queries now run together (booking summary, income/expense summary, reports, lease/booking lists, calendar) | Same results and same error order | revert |
| F3 | Account switcher loads only for people with 2+ portfolios | Same markup once loaded | revert |
| F5 | Monospace font no longer preloaded (still used where needed) | No visible change | revert |
| F7b | Toast theme no longer depends on next-themes | Same theme | revert |
| F8 | Toast code moved off public pages | Verified no public page uses toasts | revert |
| F14 | Stay page fetches stay + unavailable dates together; cover image high priority, async decoding | Layout unchanged | revert |
| F16 | Removed an unnecessary client marker on the label component | No behavior change | revert |
| F15 | Three additive database indexes (`20261216000001_phase6a_perf.sql`) | Additive; no data or rule changes | `drop index if exists` lines in the migration header |

## Not done (needs the owner's separate yes)
- F9: stop public visitors downloading Clerk (largest remaining guest-facing saving; needs a full sign-in/sign-out test).
- Remove unused packages: zustand, date-fns, react-day-picker, @supabase/ssr.
- F4b: try a leaner zod import to drop bundled languages (experiment; keep only if the build number drops).
- N1: skip the per-page Clerk profile sync on the dashboard (probably the biggest remaining dashboard latency; changes behavior).
- N10: /stays photo links expire after an hour while the page can be cached (possible broken images; correctness, not speed).
- Existing rule break: the stay booking form (client file) imports a server action.

## Not measured
Server response times (TTFB) were not measured per route, only reasoned. The audit estimated 50-400 ms faster server responses on signed-in pages; measure with `curl.exe` against `npm.cmd run start` if you want real numbers. Later phases (6B) add two permission checks per signed-in page; re-measure /dashboard against `phase6a-done`.

## Supabase Performance Advisor
Not yet pasted by the owner. Open Supabase -> Advisors -> Performance, copy the list, and send it; any warning is either fixed or explained.