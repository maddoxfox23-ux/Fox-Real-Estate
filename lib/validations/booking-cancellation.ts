import * as z from "zod";

/** Client-safe types and schema for staff cancellation with refund (Phase 5c). */

export const cancellationChoiceSchema = z.enum(["policy", "full", "none"]);
export type CancellationChoice = z.infer<typeof cancellationChoiceSchema>;

export type CancellationPreview = {
  isOnline: boolean;
  status: string;
  checkIn: string;
  paidCents: number;
  refundedCents: number;
  refundableCents: number;
  policyRefundCents: number;
  daysUntilCheckIn: number;
  policy: { fullRefundDays: number; partialRefundDays: number; partialRefundPercent: number };
};

export type CancelBookingResult = {
  refundedCents: number;
  /** Set when the booking was cancelled but the refund could not be completed; show it to the owner. */
  warning?: string;
};

export type BookingEmailLogEntry = {
  emailType:
    | "confirmation"
    | "pre_arrival"
    | "checkin_instructions"
    | "thank_you"
    | "owner_new_booking"
    | "cancellation";
  status: "sending" | "sent" | "failed" | "skipped";
  sentAt: string | null;
  attempts: number;
};
