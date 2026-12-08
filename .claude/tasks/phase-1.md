# Phase 1 — Foundation: Accounts, Properties, Dashboard

## Product context
Real estate portfolio platform for the owner plus a few partners/clients who share access to the same portfolio. Property types: long-term rentals, short-term/vacation rentals, personal holdings. Single country, single currency (USD assumed — change here if wrong).

## Goal
Signed-in users can create/join a shared account, add and edit properties, and see them on a simple dashboard.

## Scope (in)
1. **Auth**: Clerk sign-in/sign-up; Clerk user synced to Supabase.
2. **Multi-user accounts**: an `accounts` table, `accounts_memberships` (roles: owner, member), `private.user_account_ids()` helper used by all RLS policies. Owner can invite members by email (invite record only; no email sending yet).
3. **Properties**: table with name, address, type (`long_term_rental` | `short_term_rental` | `personal_holding`), purchase price, current value, status, notes. Full CRUD scoped to the user's account(s).
4. **Dashboard**: property list (cards), total portfolio value, count by type, empty state, loading skeletons.
5. **Property forms**: add/edit with Zod validation, inline errors.

## Scope (out — later phases)
Bookings/calendars, Stripe payments, tenants/leases, expenses/spreadsheets, multi-currency, public listing pages, email sending.

## Agent tasks
- **database-dev**: migrations for accounts, memberships, invites, properties; RLS on all; pgTAP tests proving a user cannot read another account's rows; regenerate `src/types/supabase.ts`.
- **backend-dev**: Clerk-authenticated server actions and routes for account creation, invites, property CRUD; Zod schemas in `lib/validations/`; write `api-contract.md`.
- **frontend-dev**: sign-in pages, dashboard, property list/cards, add/edit forms, nav; shadcn/ui base.
- **step-checker**: run all standard checks plus: cross-account data isolation test passes.

## Acceptance criteria
- `npx tsc --noEmit` and `npx next lint` pass.
- Two test users in different accounts cannot see each other's properties (pgTAP).
- A member of an account sees that account's properties; non-members get none.
- No service-role key or secrets in client code.

## Prerequisites (user, before dispatch)
- Node.js installed; Next.js 15 project scaffolded in this folder.
- Clerk and Supabase accounts/keys in `.env.local` (Claude will not handle keys).
- Docker Desktop (local Supabase) or a hosted Supabase project.
