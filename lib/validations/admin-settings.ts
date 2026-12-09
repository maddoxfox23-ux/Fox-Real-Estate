import { z } from "zod";

export * from "@/lib/validations/admin-settings-types";

/** Zod schemas for the settings hub actions (Phase 6B-2). Account settings reuse accountBookingSettingsSchema. */

export const featureFlagKeySchema = z
  .string({ error: "Unknown feature flag" })
  .regex(/^[a-z][a-z0-9_]{1,48}$/, { error: "Unknown feature flag" });

export const setFeatureFlagSchema = z.object({
  key: featureFlagKeySchema,
  enabled: z.boolean({ error: "Choose on or off" }),
});
