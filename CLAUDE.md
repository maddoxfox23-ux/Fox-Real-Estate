# Real Estate Platform

## Overview
<!-- Keep this file short and curated. Rationale for non-obvious rules goes in HTML comments like this one; they are stripped before reaching Claude. -->
Portfolio management platform for a property owner plus a few partners/clients who share access to the same portfolio. Handles long-term rentals, short-term/vacation rentals, and personal holdings. Single country and currency (USD) for now.

Constraints:
- Multi-user: every row belongs to an account; users only ever see their own account's data.
- The user is not technical. Explain outcomes in plain language, run commands for them, and ask before installs or anything hard to undo.
- Current phase spec: `.claude/tasks/phase-6.md`.

## Tech stack & guardrails
Next.js 15 (App Router), TypeScript, Supabase (Postgres + RLS), Clerk (auth), Stripe (later phases), shadcn/ui, Tailwind, Zod, react-hook-form, Zustand.

Do not:
- Use `any` in TypeScript.
- Use raw SQL outside `supabase/migrations/`.
- Import the Supabase server client or `actions/` into `"use client"` files.
- Put the service-role key, Stripe secrets, or any key in client code. The user adds keys to `.env.local`; Claude never reads, writes, or prints them.
- Add libraries not listed above without asking.

## Commands
<!-- Project is not scaffolded yet; these are the standard commands and become valid once it is. -->
```powershell
npm run dev                  # start the app locally (on this PC use npm.cmd; PowerShell blocks npm.ps1)
npx tsc --noEmit             # type-check (run before calling work done)
npm run lint                 # lint
supabase db reset            # rebuild local DB from migrations + seed
supabase test db             # run all database tests
supabase gen types typescript --local --schema public,private > src/types/supabase.ts
```
Run a single database test file: `supabase test db supabase/tests/<name>.sql`

## Directory map
| Path | Contents | Owner |
|---|---|---|
| `supabase/migrations/`, `supabase/seed.sql`, `supabase/tests/` | Schema, RLS, seed, pgTAP tests | `database-dev` |
| `src/types/supabase.ts` | DB types (hand-updated by database-dev for now; regenerate when the local CLI is available) | `database-dev` |
| `app/api/`, `actions/`, `middleware.ts`, `lib/supabase/`, `lib/stripe/`, `lib/email/`, `lib/auth/`, `lib/validations/` | Server layer, Zod schemas | `backend-dev` |
| `app/(pages)/`, `app/(public)/`, `app/(admin)/`, `components/`, `styles/`, `lib/hooks/`, `lib/stores/`, `lib/utils/` | UI | `frontend-dev` |
| `.claude/tasks/` | `phase-N.md` specs, `active/` task files, `completed/` reports + `api-contract.md` | `senior-manager` |

Data flow: Postgres (RLS) â†’ Server Components / Server Actions â†’ UI. New files go under the owning agent's paths above.

## Agent routing
Delegate to the agent that owns the files; don't do their work in the main session.

| Task | Agent |
|---|---|
| Plan a phase, split work, coordinate agents | `senior-manager` |
| Migrations, RLS, seed, DB types | `database-dev` |
| API routes, server actions, middleware, Zod schemas, Stripe | `backend-dev` |
| Pages, components, styles, hooks, forms | `frontend-dev` |
| Verify finished work | `step-checker` |

- Phase-level or cross-area work â†’ `senior-manager` first; it dispatches the rest.
- Single-area change â†’ call that one agent directly.
- Order: `database-dev` â†’ `backend-dev` + `frontend-dev` (parallel once `.claude/tasks/completed/api-contract.md` exists) â†’ `step-checker`.
- Never edit outside an agent's ownership; route to the owner.

## Read when relevant (progressive disclosure)
- Starting or planning a phase â†’ `.claude/tasks/phase-N.md`
- Building UI against the API â†’ `.claude/tasks/completed/api-contract.md`
- Checking what an agent did â†’ `.claude/tasks/completed/<agent>-<task>.json`
- Add detailed guides as separate files (e.g. `docs/testing.md`) and link them here rather than growing this file. Use `.claude/rules/*.md` with `paths:` frontmatter for rules that only apply to certain folders.

## Maintenance
- When Claude repeats a mistake, add one concise rule here; prune stale rules periodically.
- Repeatable multi-step procedures (deploy checklist, PR review) belong in `.claude/skills/`, not here.
- Personal overrides go in `CLAUDE.local.md`; never put secrets in any CLAUDE file.
- Style/formatting is enforced by linters, not by this file.
- Security boundaries (blocking commands, protecting `.env*`) need `permissions.deny` rules or hooks in `.claude/settings.json`; this file is advisory only.
