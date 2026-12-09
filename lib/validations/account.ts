import * as z from "zod";

export const accountNameSchema = z
  .string({ error: "Name is required" })
  .trim()
  .min(1, { error: "Name is required" })
  .max(120, { error: "Name must be 120 characters or fewer" });

export const accountRoleSchema = z.enum(["owner", "member"]);

export const inviteSchema = z.object({
  email: z
    .string({ error: "Email is required" })
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: "Enter a valid email address" })),
  role: accountRoleSchema.default("member"),
});

export const acceptInviteSchema = z.object({
  token: z.uuid({ error: "Invalid invite token" }),
});

export const setActiveAccountSchema = z.object({
  accountId: z.uuid({ error: "Invalid account" }),
});

export type SetActiveAccountInput = z.input<typeof setActiveAccountSchema>;
export type AccountRole = z.infer<typeof accountRoleSchema>;
export type InviteInput = z.input<typeof inviteSchema>;
export type InviteValues = z.output<typeof inviteSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
