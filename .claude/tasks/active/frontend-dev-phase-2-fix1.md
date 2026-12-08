# frontend-dev — phase-2 fix round 1

## Goal
Make the lease and payment forms send RAW dollar input to their server actions so money is not converted to cents twice.

## Inputs
- C:\Users\maddo\Desktop\Claude Real Rstate\.claude\tasks\completed\step-checker-phase-2.json (finding B1)
- C:\Users\maddo\Desktop\Claude Real Rstate\components\leases\lease-form.tsx (around line 114)
- C:\Users\maddo\Desktop\Claude Real Rstate\components\payments\payment-form.tsx (around line 109)
- C:\Users\maddo\Desktop\Claude Real Rstate\lib\validations\lease.ts, lib\validations\payment.ts (read-only; schemas convert dollars -> cents, and the actions re-parse input with the same schema)

## Problem
`handleSubmit(onSubmit)` hands `onSubmit` the Zod OUTPUT, where `monthly_rent`, `security_deposit`, `amount` are already integer cents. The actions take `*FormInput` (dollars) and parse again, so $1,250 becomes 12,500,000 cents.

## Required change
In BOTH forms: keep `handleSubmit` for client validation, but pass the raw form input to the action, e.g. destructure `getValues` from `useForm` and call `await action(getValues())` (typed as `LeaseFormInput` / `PaymentFormInput`). Ignore the parsed `values` argument (rename to `_values` or drop the parameter; make sure lint does not flag an unused var — dropping the parameter is simplest). Check whether payment-form has both create and edit paths and fix every call site. Check the tenant form only to confirm it is unaffected (no money fields); do not change it unless needed.
Also ensure edit-mode defaults remain dollars (`(cents / 100).toFixed(2)`).

## File Scope
- components/leases/lease-form.tsx
- components/payments/payment-form.tsx
- .claude/tasks/completed/frontend-dev-phase-2.json (append a note under "notes": "fix1: forms send raw dollar input (B1)" and add nothing else)
Nothing else. No .env*. If you lack a shell, say so; do not claim anything compiled.

## Verification
- grep: neither form calls `action(values)` with the parsed output; both call the action with `getValues()` (or equivalent raw input).
- Completion JSON updated.
