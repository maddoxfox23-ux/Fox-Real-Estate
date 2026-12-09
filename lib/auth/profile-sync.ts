/**
 * Shared names for the throttle on the Clerk -> public.users profile sync (see ensureAccount).
 * Constants only, so it is safe to import from middleware.ts (edge runtime).
 *
 * The cookie value is the Clerk user id. It ONLY throttles how often the profile is refreshed;
 * it is never used for authorization.
 */
export const PROFILE_SYNCED_COOKIE = "profile_synced";
export const PROFILE_SYNCED_MAX_AGE_SECONDS = 60 * 60 * 24;

/** Set by middleware on the forwarded request (and stripped from client input) when a sync is due. */
export const PROFILE_SYNC_DUE_HEADER = "x-profile-sync-due";
