import * as z from "zod";
import type { Tables } from "@/src/types/supabase";
import {
  isoDateSchema,
  optionalTextSchema,
  positiveCentsSchema,
} from "@/lib/validations/money";
import { paymentMethodSchema } from "@/lib/validations/payment";

export const bookingPaymentKindSchema = z.enum(["deposit", "payment", "refund"]);
export type BookingPaymentKind = z.infer<typeof bookingPaymentKindSchema>;

export const BOOKING_PAYMENT_KIND_LABELS: Record<BookingPaymentKind, string> = {
  deposit: "Deposit",
  payment: "Payment",
  refund: "Refund",
};

export const bookingPaymentFormSchema = z.object({
  amount: positiveCentsSchema("Enter an amount"),
  paid_on: isoDateSchema("Enter the date paid"),
  kind: bookingPaymentKindSchema.default("payment"),
  method: paymentMethodSchema,
  note: optionalTextSchema(1000),
});

/** amount is dollars on input and integer cents on output. */
export type BookingPaymentFormInput = z.input<typeof bookingPaymentFormSchema>;
export type BookingPaymentFormValues = z.output<typeof bookingPaymentFormSchema>;

export type BookingPayment = Tables<"booking_payments">;
