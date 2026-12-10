/** Client-safe custom field types and constants (Phase 6B-3). No zod, no server imports. */

export const CUSTOM_ENTITIES = ["properties", "tenants", "leases", "bookings", "expenses"] as const;
export type CustomEntity = (typeof CUSTOM_ENTITIES)[number];

export const CUSTOM_FIELD_TYPES = [
  "text",
  "long_text",
  "number",
  "date",
  "boolean",
  "choice",
  "money_cents",
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export type CustomValue = string | number | boolean | null;
export type CustomValues = Record<string, CustomValue>;

export type CustomFieldOption = { value: string; label: string; archived: boolean };

export type CustomFieldDef = {
  id: string;
  entity: CustomEntity;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  required: boolean;
  visible: boolean;
  readOnly: boolean;
  helpText: string;
  /** Empty for every type except "choice". */
  options: CustomFieldOption[];
  sortOrder: number;
  archived: boolean;
};

export type CustomFieldInput = {
  entity: CustomEntity;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  required: boolean;
  visible: boolean;
  readOnly: boolean;
  helpText: string;
  options: CustomFieldOption[];
};

/** Input of the five entities' create/update actions. Omit customValues to leave stored values untouched. */
export type WithCustomValues<T> = T & { customValues?: CustomValues };

export const CUSTOM_TEXT_MAX = 500;
export const CUSTOM_LONG_TEXT_MAX = 4000;
export const CUSTOM_MONEY_MAX_CENTS = 1_000_000_000;
