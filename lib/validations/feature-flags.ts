import type { FeatureFlagDefinition } from "@/lib/validations/admin-settings-types";

/**
 * Client-safe: the code registry of feature flags. A flag can only be switched in the settings hub if it is
 * listed here, and it only does something if code reads it with isFeatureEnabled (lib/auth/feature-flags.ts,
 * server-only). EMPTY on purpose: no flag is honored by any code yet, so the hub hides the section.
 *
 * To add a flag: add an entry here AND call isFeatureEnabled(accountId, key) where it should take effect.
 */
export const FEATURE_FLAGS: ReadonlyArray<FeatureFlagDefinition> = [];

export function findFeatureFlag(key: string): FeatureFlagDefinition | undefined {
  return FEATURE_FLAGS.find((flag) => flag.key === key);
}
