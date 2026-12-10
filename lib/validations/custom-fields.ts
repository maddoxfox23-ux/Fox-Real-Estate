import * as z from "zod";
import {
  CUSTOM_ENTITIES,
  CUSTOM_FIELD_TYPES,
  CUSTOM_LONG_TEXT_MAX,
  CUSTOM_MONEY_MAX_CENTS,
  CUSTOM_TEXT_MAX,
  type CustomFieldDef,
} from "@/lib/validations/custom-fields-types";
import { isValidIsoDate } from "@/lib/validations/money";

/** Zod schemas for custom fields (Phase 6B-3). Mirrors the database rules; the database is the final authority. */

export const customEntitySchema = z.enum(CUSTOM_ENTITIES, { error: "Unknown record type" });

export const customFieldIdSchema = z.uuid({ error: "Custom field not found" });

const optionSchema = z.object({
  value: z.string().regex(/^[a-z0-9_]{1,40}$/, {
    error: "Option values use 1-40 lowercase letters, digits or underscores",
  }),
  label: z
    .string()
    .trim()
    .min(1, { error: "Every option needs a label" })
    .max(80, { error: "Option labels must be 80 characters or fewer" }),
  archived: z.boolean().default(false),
});

const definitionShape = {
  label: z
    .string({ error: "Enter a label" })
    .trim()
    .min(1, { error: "Enter a label" })
    .max(80, { error: "Use 80 characters or fewer" }),
  fieldType: z.enum(CUSTOM_FIELD_TYPES, { error: "Choose a field type" }),
  required: z.boolean(),
  visible: z.boolean(),
  readOnly: z.boolean(),
  helpText: z.string().trim().max(200, { error: "Use 200 characters or fewer" }),
  options: z.array(optionSchema).max(50, { error: "At most 50 options" }),
};

type OptionsCheck = { fieldType: string; options: { value: string }[] };

function checkOptions(value: OptionsCheck, ctx: z.RefinementCtx): void {
  if (value.fieldType !== "choice") return;
  if (value.options.length === 0) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least one option" });
  } else if (new Set(value.options.map((o) => o.value)).size !== value.options.length) {
    ctx.addIssue({ code: "custom", path: ["options"], message: "Option values must be unique" });
  }
}

export const createCustomFieldSchema = z
  .object({
    entity: customEntitySchema,
    key: z.string({ error: "Enter a key" }).regex(/^[a-z][a-z0-9_]{1,40}$/, {
      error: "Use 2-41 lowercase letters, digits or underscores, starting with a letter",
    }),
    ...definitionShape,
  })
  .superRefine(checkOptions);

export const updateCustomFieldSchema = z.object(definitionShape).superRefine(checkOptions);

export const reorderCustomFieldsSchema = z.object({
  entity: customEntitySchema,
  orderedIds: z
    .array(customFieldIdSchema)
    .min(1, { error: "Nothing to reorder" })
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, { error: "A field is listed twice" }),
});

/** Shape check of the customValues object, before any database call. */
export const customValuesShapeSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()], { error: "Enter a valid value" }),
  { error: "Custom field values are not valid" },
);

/** Schema for one NEW or CHANGED non-empty value, built from its definition. */
export function customValueSchema(def: CustomFieldDef): z.ZodType {
  const label = def.label;
  switch (def.fieldType) {
    case "text":
    case "long_text": {
      const max = def.fieldType === "text" ? CUSTOM_TEXT_MAX : CUSTOM_LONG_TEXT_MAX;
      return z
        .string({ error: `${label} needs text` })
        .max(max, { error: `${label} must be ${max} characters or fewer` });
    }
    case "number":
      return z.number({ error: `${label} needs a number` });
    case "money_cents": {
      const error = `${label} needs an amount from $0 to $10,000,000`;
      return z.number({ error }).int({ error }).min(0, { error }).max(CUSTOM_MONEY_MAX_CENTS, { error });
    }
    case "date": {
      const error = `${label} needs a real date (YYYY-MM-DD)`;
      return z.string({ error }).refine(isValidIsoDate, { error });
    }
    case "boolean":
      return z.boolean({ error: `${label} needs yes or no` });
    case "choice": {
      const error = `Choose an available option for ${label}`;
      const allowed = def.options.filter((o) => !o.archived).map((o) => o.value);
      return z.string({ error }).refine((value) => allowed.includes(value), { error });
    }
  }
}
