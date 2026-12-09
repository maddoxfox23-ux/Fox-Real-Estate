import { z } from "zod";
import { ADMIN_ENTITIES, AUDIT_ACTIONS, type AuditAction } from "@/lib/validations/admin-types";
import { isValidIsoDate, optionalTextSchema } from "@/lib/validations/money";

/**
 * Zod schemas for the admin console (Phase 6B-1). Server-side use. Client components should import
 * types and constants from "@/lib/validations/admin-types" so zod is not pulled into the browser bundle.
 */
export * from "@/lib/validations/admin-types";

type Issue = { code: "custom"; message: string; input: unknown };

export const adminEntitySchema = z.enum(ADMIN_ENTITIES, { error: "Unknown area" });

export const roleNameSchema = z
  .string({ error: "Enter a role name" })
  .trim()
  .min(1, { error: "Enter a role name" })
  .max(60, { error: "Use 60 characters or fewer" });

/** Max 300 characters (matches the database check). ""/null/undefined -> null. */
export const roleDescriptionSchema = optionalTextSchema(300);

export const roleIdSchema = z.uuid({ error: "Role not found" });

export const createRoleSchema = z.object({
  name: roleNameSchema,
  description: roleDescriptionSchema,
  copyFromRoleId: z
    .union([z.uuid({ error: "Choose a role to copy" }), z.literal(""), z.null()])
    .optional()
    .transform((value): string | null => (value ? value : null)),
});
export type CreateRoleValues = z.output<typeof createRoleSchema>;

export const updateRoleSchema = z.object({
  name: roleNameSchema,
  description: roleDescriptionSchema,
});
export type UpdateRoleValues = z.output<typeof updateRoleSchema>;

export const rolePermissionSchema = z.object({
  entity: adminEntitySchema,
  canCreate: z.boolean(),
  canRead: z.boolean(),
  canUpdate: z.boolean(),
  canDelete: z.boolean(),
});

/** One entry per entity (no duplicates). Entities left out are not changed. */
export const setRolePermissionsSchema = z
  .array(rolePermissionSchema)
  .min(1, { error: "Nothing to save" })
  .max(ADMIN_ENTITIES.length)
  .refine((rows) => new Set(rows.map((row) => row.entity)).size === rows.length, {
    error: "Each area can only appear once",
  });

export const memberUserIdSchema = z
  .string({ error: "Member not found" })
  .trim()
  .min(1, { error: "Member not found" })
  .max(200, { error: "Member not found" });

const optionalTrimmed = z
  .string()
  .nullish()
  .transform((value): string | undefined => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  });

function optionalIsoDate(message: string) {
  return optionalTrimmed.transform((value, ctx): string | undefined => {
    if (value === undefined) return undefined;
    if (!isValidIsoDate(value)) {
      ctx.issues.push({ code: "custom", message, input: value } satisfies Issue);
      return z.NEVER;
    }
    return value;
  });
}

export const auditFiltersSchema = z
  .object({
    entity: optionalTrimmed.transform((value, ctx): string | undefined => {
      if (value === undefined) return undefined;
      if (!/^[a-z_]{1,60}$/.test(value)) {
        ctx.issues.push({ code: "custom", message: "Unknown record type", input: value } satisfies Issue);
        return z.NEVER;
      }
      return value;
    }),
    action: optionalTrimmed.transform((value, ctx): AuditAction | undefined => {
      if (value === undefined) return undefined;
      const match = AUDIT_ACTIONS.find((candidate) => candidate === value);
      if (!match) {
        ctx.issues.push({ code: "custom", message: "Unknown action", input: value } satisfies Issue);
        return z.NEVER;
      }
      return match;
    }),
    actorUserId: optionalTrimmed.transform((value, ctx): string | undefined => {
      if (value !== undefined && value.length > 200) {
        ctx.issues.push({ code: "custom", message: "Unknown user", input: value } satisfies Issue);
        return z.NEVER;
      }
      return value;
    }),
    dateFrom: optionalIsoDate("Enter a valid start date"),
    dateTo: optionalIsoDate("Enter a valid end date"),
    page: z.coerce.number().int().min(1, { error: "Page must be 1 or more" }).max(100000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1, { error: "Page size must be 1 or more" })
      .max(100, { error: "Page size can be 100 at most" })
      .default(25),
  })
  .refine((value) => !value.dateFrom || !value.dateTo || value.dateFrom <= value.dateTo, {
    error: "The end date must be on or after the start date",
    path: ["dateTo"],
  });
export type AuditFilterValues = z.output<typeof auditFiltersSchema>;
