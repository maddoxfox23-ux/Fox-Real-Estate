import * as z from "zod";
import type { Tables } from "@/src/types/supabase";
import {
  isoDateSchema,
  isValidIsoDate,
  optionalTextSchema,
  positiveCentsSchema,
} from "@/lib/validations/money";

export const paymentMethodSchema = z.enum(["cash", "check", "transfer", "other"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  check: "Check",
  transfer: "Bank transfer",
  other: "Other",
};

const PERIOD_MESSAGE = "Choose the rent month";

/** Accepts "YYYY-MM" or "YYYY-MM-DD"; outputs "YYYY-MM-01". */
const periodMonthSchema = z
  .string({ error: PERIOD_MESSAGE })
  .trim()
  .transform((value, ctx): string => {
    const monthOnly = /^\d{4}-\d{2}$/.test(value);
    const candidate = monthOnly ? `${value}-01` : value;
    if (!isValidIsoDate(candidate)) {
      ctx.issues.push({ code: "custom", message: PERIOD_MESSAGE, input: value });
      return z.NEVER;
    }
    return `${candidate.slice(0, 7)}-01`;
  });

export const paymentFormSchema = z.object({
  amount: positiveCentsSchema("Enter an amount"),
  paid_on: isoDateSchema("Enter the date paid"),
  period_month: periodMonthSchema,
  method: paymentMethodSchema,
  note: optionalTextSchema(1000),
});

/** amount is dollars on input and integer cents on output. */
export type PaymentFormInput = z.input<typeof paymentFormSchema>;
export type PaymentFormValues = z.output<typeof paymentFormSchema>;

export type RentPayment = Tables<"rent_payments">;
