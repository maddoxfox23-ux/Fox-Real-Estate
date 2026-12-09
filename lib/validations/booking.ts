import * as z from "zod";
import type { Tables } from "@/src/types/supabase";
import {
  isoDateSchema,
  isValidIsoDate,
  optionalNullableCentsSchema,
  optionalTextSchema,
  positiveCentsSchema,
} from "@/lib/validations/money";

export const bookingStatusSchema = z.enum(["confirmed", "cancelled"]);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;
// Every status the database can hold (staff can only set the two above; the others come from online checkout).
export type StoredBookingStatus = BookingStatus | "pending_payment" | "expired";

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

export const bookingViewSchema = z.enum(["upcoming", "past", "cancelled"]);
export type BookingView = z.infer<typeof bookingViewSchema>;

export const BOOKING_VIEW_LABELS: Record<BookingView, string> = {
  upcoming: "Upcoming",
  past: "Past",
  cancelled: "Cancelled",
};

export type Booking = Tables<"bookings">;

/** Nights between two "YYYY-MM-DD" dates (check_out exclusive). null if invalid or check_out <= check_in. */
export function nightsBetween(checkIn: string, checkOut: string): number | null {
  if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut)) return null;
  const [y1, m1, d1] = checkIn.split("-").map(Number);
  const [y2, m2, d2] = checkOut.split("-").map(Number);
  const nights = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
  return nights > 0 ? nights : null;
}

const optionalEmail = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null => {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim().toLowerCase();
    if (trimmed === "") return null;
    if (trimmed.length > 320 || !z.email().safeParse(trimmed).success) {
      ctx.issues.push({ code: "custom", message: "Enter a valid email", input: value });
      return z.NEVER;
    }
    return trimmed;
  });

const GUEST_COUNT_MESSAGE = "Guest count must be between 1 and 50";

const guestCountSchema = z
  .union([z.string(), z.number()], { error: GUEST_COUNT_MESSAGE })
  .optional()
  .transform((value, ctx): number => {
    if (value === undefined) return 1;
    if (typeof value === "string" && value.trim() === "") return 1;
    const n = typeof value === "string" ? Number(value.trim()) : value;
    if (!Number.isInteger(n) || n < 1 || n > 50) {
      ctx.issues.push({ code: "custom", message: GUEST_COUNT_MESSAGE, input: value });
      return z.NEVER;
    }
    return n;
  });

export const bookingFormSchema = z
  .object({
    property_id: z.uuid({ error: "Choose a property" }),
    guest_name: z
      .string({ error: "Guest name is required" })
      .trim()
      .min(1, { error: "Guest name is required" })
      .max(200, { error: "Guest name must be 200 characters or fewer" }),
    guest_email: optionalEmail,
    guest_phone: optionalTextSchema(40),
    check_in: isoDateSchema("Enter the check-in date"),
    check_out: isoDateSchema("Enter the check-out date"),
    nightly_rate: positiveCentsSchema("Enter the nightly rate"),
    total: optionalNullableCentsSchema,
    guest_count: guestCountSchema,
    status: bookingStatusSchema.default("confirmed"),
    notes: optionalTextSchema(5000),
  })
  .refine((v) => v.check_out > v.check_in, {
    path: ["check_out"],
    error: "Check-out must be after check-in",
  });

/** nightly_rate / total are dollars on input and integer cents on output (total: null = nights x rate). */
export type BookingFormInput = z.input<typeof bookingFormSchema>;
export type BookingFormValues = z.output<typeof bookingFormSchema>;

export type BookingListItem = Booking & {
  property: { id: string; name: string };
  nights: number;
  paidCents: number;
  balanceDueCents: number;
};

export type CalendarDay = {
  date: string;
  dayOfMonth: number;
  weekday: number;
  isToday: boolean;
  isPast: boolean;
  /** pending = unpaid online hold (status pending_payment); show it labelled, not as a confirmed stay. */
  night: { bookingId: string; guestName: string; isCheckIn: boolean; pending?: boolean } | null;
  checkOut: { bookingId: string; guestName: string } | null;
};

export type PropertyMonthStats = {
  month: string;
  daysInMonth: number;
  nightsBooked: number;
  occupancyPct: number;
  revenueCents: number;
};

export type PropertyCalendar = {
  property: { id: string; name: string };
  month: string;
  prevMonth: string;
  nextMonth: string;
  today: string;
  days: CalendarDay[];
  bookings: BookingListItem[];
  stats: PropertyMonthStats;
};

export type UpcomingCheckIn = {
  bookingId: string;
  propertyId: string;
  propertyName: string;
  guestName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
};

export type BookingSummary = {
  month: string;
  shortTermPropertyCount: number;
  nightsBooked: number;
  availableNights: number;
  occupancyPct: number;
  revenueCents: number;
  upcomingCheckIns: UpcomingCheckIn[];
  outstandingCents: number;
  outstandingCount: number;
};
