import * as z from "zod";
import type { Tables } from "@/src/types/supabase";
import {
  isoDateSchema,
  optionalCentsSchema,
  optionalIsoDateSchema,
  optionalTextSchema,
  positiveCentsSchema,
} from "@/lib/validations/money";

export const leaseStatusSchema = z.enum(["upcoming", "active", "ended"]);
export type LeaseStatus = z.infer<typeof leaseStatusSchema>;

export const LEASE_STATUS_LABELS: Record<LeaseStatus, string> = {
  upcoming: "Upcoming",
  active: "Active",
  ended: "Ended",
};

const dueDaySchema = z
  .union([z.string(), z.number()], { error: "Due day must be between 1 and 28" })
  .transform((value, ctx): number => {
    const n = typeof value === "string" ? (value.trim() === "" ? NaN : Number(value.trim())) : value;
    if (!Number.isInteger(n) || n < 1 || n > 28) {
      ctx.issues.push({
        code: "custom",
        message: "Due day must be between 1 and 28",
        input: value,
      });
      return z.NEVER;
    }
    return n;
  });

export const leaseFormSchema = z
  .object({
    property_id: z.uuid({ error: "Choose a property" }),
    primary_tenant_id: z.uuid({ error: "Choose a tenant" }),
    start_date: isoDateSchema("Enter a start date"),
    end_date: optionalIsoDateSchema("Enter a valid end date"),
    monthly_rent: positiveCentsSchema("Enter the monthly rent"),
    due_day: dueDaySchema,
    security_deposit: optionalCentsSchema,
    status: leaseStatusSchema.default("upcoming"),
    notes: optionalTextSchema(5000),
  })
  .refine((v) => v.end_date === null || v.end_date >= v.start_date, {
    path: ["end_date"],
    error: "End date must be on or after the start date",
  });

/** monthly_rent / security_deposit are dollars on input and integer cents on output. */
export type LeaseFormInput = z.input<typeof leaseFormSchema>;
export type LeaseFormValues = z.output<typeof leaseFormSchema>;

export type LeaseBalance = {
  periodMonth: string; // "YYYY-MM-01"
  rentDueThisMonthCents: number;
  paidThisMonthCents: number;
  outstandingCents: number;
  pastDueCents: number;
  isOverdue: boolean;
  nextDueDate: string | null;
};

export type LeaseListItem = Tables<"leases"> & {
  property: { id: string; name: string };
  tenant: { id: string; full_name: string };
  balance: LeaseBalance | null; // null only if the balance query returned no row
};

export type PropertyOccupancy = Record<
  string,
  { leaseId: string; tenantName: string; monthlyRentCents: number }
>;

export type RentSummary = {
  longTermPropertyCount: number;
  occupiedCount: number;
  vacantCount: number;
  monthlyRentRollCents: number;
  overdueCount: number;
  outstandingCents: number;
};
