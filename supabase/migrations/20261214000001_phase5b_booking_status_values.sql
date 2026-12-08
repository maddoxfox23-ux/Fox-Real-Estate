-- Phase 5b (part 1 of 2): new booking_status values for online checkout.
-- Must run BEFORE 20261214000002_phase5b_checkout.sql and in its own transaction: Postgres does not let a
-- value added with ALTER TYPE ... ADD VALUE be used until the adding transaction has committed.
-- Safe to re-run (idempotent).
alter type public.booking_status add value if not exists 'pending_payment';
alter type public.booking_status add value if not exists 'expired';
