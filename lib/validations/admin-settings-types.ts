import type { AdminSystemHealth } from "@/src/types/supabase";

/**
 * Client-safe types and constants for the settings hub and health page (Phase 6B-2).
 * No zod, no server imports, so "use client" components can import from here
 * (or from lib/validations/admin-settings, which re-exports it).
 */

/** Environment variables whose PRESENCE (never value) is reported to platform admins. */
export const CONFIG_KEYS = [
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "CRON_SECRET",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

/** `config` is null unless the caller is a platform admin. Booleans only: true = the variable is set and non-empty. */
export type SystemHealth = AdminSystemHealth & { config: Record<string, boolean> | null };

export type AccountSettingsSummary = {
  notifyOwnerOnBooking: boolean;
  /** null = emails go to the account email. */
  ownerNotificationEmail: string | null;
  guestDataRetentionMonths: number;
};

/** Status of one property's guest settings (edited on /properties/[id]/guest-settings). */
export type PropertyGuestSettingsStatus = {
  propertyId: string;
  name: string;
  propertyType: string;
  status: string;
  isPublished: boolean;
  /** false when the property has no booking-settings row (defaults apply). */
  hasSettings: boolean;
  timezone: string | null;
  preArrivalEnabled: boolean | null;
  checkinInstructionsEnabled: boolean | null;
  thankYouEnabled: boolean | null;
  /** true when check-in instructions text exists. The text itself is never returned. */
  hasCheckinInstructions: boolean;
  fullRefundDays: number | null;
  partialRefundDays: number | null;
  partialRefundPercent: number | null;
};

export type SettingsOverview = {
  /** admin.update in the active account. When false the hub should be read-only. */
  canUpdate: boolean;
  account: AccountSettingsSummary;
  properties: PropertyGuestSettingsStatus[];
};

export type FeatureFlagDefinition = {
  /** Lowercase snake_case, 2-49 chars, starts with a letter (database rule). */
  key: string;
  label: string;
  description: string;
  default: boolean;
};

export type FeatureFlagRow = FeatureFlagDefinition & {
  /** Effective value: the stored value when set, otherwise the registry default. */
  enabled: boolean;
  /** true when a stored value exists for this account. */
  isSet: boolean;
  updatedAt: string | null;
};
