"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  customValuesDbError,
  prepareCustomValues,
  toCustomValues,
} from "@/lib/supabase/custom-fields";
import type { CustomValues, WithCustomValues } from "@/lib/validations/custom-fields-types";
import { getCurrentAccount } from "@/actions/accounts";
import {
  bookingFormSchema,
  bookingViewSchema,
  nightsBetween,
  type Booking,
  type BookingFormInput,
  type BookingListItem,
  type BookingSummary,
  type BookingView,
  type CalendarDay,
  type PropertyCalendar,
  type UpcomingCheckIn,
} from "@/lib/validations/booking";
import { fieldErrorsFromIssues } from "@/lib/validations/money";
import type { Database } from "@/src/types/supabase";
import type { ActionResult } from "@/lib/validations/result";

type BalanceRow = Database["public"]["Functions"]["booking_balances"]["Returns"][number];
type DbError = { code?: string; message?: string };
type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const GENERIC_ERROR = "Something went wrong. Please try again.";
const NOT_FOUND = "Booking not found";
const PROPERTY_NOT_FOUND = "Property not found";
const OWNERS_ONLY = "Only an account owner can delete bookings";
const FIX_FIELDS = "Please fix the highlighted fields";
const OVERLAP_MESSAGE =
  "These dates overlap another booking for this property. (The check-out day can be the next guest's check-in day.)";
const NOT_SHORT_TERM_MESSAGE = "Bookings can only be added to short-term rental properties.";
const BAD_PROPERTY_MESSAGE = "Choose a property from this account.";
const NO_CALENDAR_MESSAGE = "Calendars are only available for short-term rental properties.";
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function friendlyError(context: string, error: DbError): string {
  console.error(`[actions/bookings:${context}]`, error);
  if (error.code === "42501") return "You don't have permission to do that";
  return GENERIC_ERROR;
}

function mutationError(context: string, error: DbError): ActionResult<never> {
  if (error.code === "23P01") {
    console.error(`[actions/bookings:${context}]`, error);
    return { ok: false, error: OVERLAP_MESSAGE, fieldErrors: { check_in: [OVERLAP_MESSAGE] } };
  }
  if (error.code === "BK001") {
    console.error(`[actions/bookings:${context}]`, error);
    return {
      ok: false,
      error: NOT_SHORT_TERM_MESSAGE,
      fieldErrors: { property_id: [NOT_SHORT_TERM_MESSAGE] },
    };
  }
  if (error.code === "23503") {
    console.error(`[actions/bookings:${context}]`, error);
    return {
      ok: false,
      error: BAD_PROPERTY_MESSAGE,
      fieldErrors: { property_id: [BAD_PROPERTY_MESSAGE] },
    };
  }
  if (error.code === "23514") {
    console.error(`[actions/bookings:${context}]`, error);
    return { ok: false, error: FIX_FIELDS };
  }
  return { ok: false, error: friendlyError(context, error) };
}

function revalidateBookings(id: string, ...propertyIds: string[]): void {
  revalidatePath("/bookings");
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/dashboard");
  for (const propertyId of new Set(propertyIds)) {
    revalidatePath(`/properties/${propertyId}/calendar`);
  }
}

/** Parses "YYYY-MM" into numeric parts. */
function parseMonth(month: string): { year: number; monthIndex: number } {
  const [y, m] = month.split("-").map(Number);
  return { year: y, monthIndex: m - 1 };
}

function monthString(year: number, monthIndex: number): string {
  const d = new Date(Date.UTC(year, monthIndex, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function occupancy(nightsBooked: number, days: number): number {
  if (days <= 0) return 0;
  return Math.round((nightsBooked * 1000) / days) / 10;
}

function addDaysUtc(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Attaches property name and balance to booking rows (follow-up queries, no embeds). */
async function hydrateBookings(
  supabase: SupabaseClient,
  accountId: string,
  bookings: Booking[],
  balanceRows: BalanceRow[],
): Promise<ActionResult<BookingListItem[]>> {
  if (bookings.length === 0) return { ok: true, data: [] };

  const propertyIds = [...new Set(bookings.map((b) => b.property_id))];
  const { data: properties, error } = await supabase
    .from("properties")
    .select("id, name")
    .eq("account_id", accountId)
    .in("id", propertyIds);
  if (error) return { ok: false, error: friendlyError("hydrateBookings", error) };

  const propertyById = new Map(properties.map((p) => [p.id, p]));
  const balanceByBooking = new Map(balanceRows.map((b) => [b.booking_id, b]));

  return {
    ok: true,
    data: bookings.map((booking) => {
      const balance = balanceByBooking.get(booking.id);
      return {
        ...booking,
        property: propertyById.get(booking.property_id) ?? {
          id: booking.property_id,
          name: "Unknown property",
        },
        nights: nightsBetween(booking.check_in, booking.check_out) ?? 0,
        paidCents: balance?.paid_cents ?? 0,
        balanceDueCents: balance?.balance_due_cents ?? 0,
      };
    }),
  };
}

export async function listBookings(view?: BookingView): Promise<ActionResult<BookingListItem[]>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsedView = bookingViewSchema.safeParse(view);
  const activeView: BookingView = parsedView.success ? parsedView.data : "upcoming";

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const today = todayUtc();
    const supabase = await createSupabaseServerClient();
    let query = supabase.from("bookings").select().eq("account_id", current.data.id);
    if (activeView === "upcoming") {
      query = query
        .eq("status", "confirmed")
        .gt("check_out", today)
        .order("check_in", { ascending: true });
    } else if (activeView === "past") {
      query = query
        .eq("status", "confirmed")
        .lte("check_out", today)
        .order("check_in", { ascending: false });
    } else {
      query = query.eq("status", "cancelled").order("check_in", { ascending: false });
    }
    const [bookingsResult, balancesResult] = await Promise.all([
      query,
      supabase.rpc("booking_balances").eq("account_id", current.data.id),
    ]);
    const { data: bookings, error } = bookingsResult;
    if (error) return { ok: false, error: friendlyError("listBookings", error) };

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("listBookings", balanceError) };

    return await hydrateBookings(supabase, current.data.id, bookings, balances);
  } catch (error) {
    console.error("[actions/bookings:listBookings]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getBooking(
  id: string,
): Promise<ActionResult<BookingListItem & { customValues: CustomValues }>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const [bookingResult, balancesResult] = await Promise.all([
      supabase
        .from("bookings")
        .select()
        .eq("id", id)
        .eq("account_id", current.data.id)
        .maybeSingle(),
      supabase.rpc("booking_balances").eq("account_id", current.data.id).eq("booking_id", id),
    ]);
    const { data: booking, error } = bookingResult;
    if (error) return { ok: false, error: friendlyError("getBooking", error) };
    if (!booking) return { ok: false, error: NOT_FOUND };

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("getBooking", balanceError) };

    const hydrated = await hydrateBookings(supabase, current.data.id, [booking], balances);
    if (!hydrated.ok) return hydrated;
    const item = hydrated.data[0];
    if (!item) return { ok: false, error: NOT_FOUND };
    return { ok: true, data: { ...item, customValues: toCustomValues(item.custom_values) } };
  } catch (error) {
    console.error("[actions/bookings:getBooking]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function createBooking(
  input: WithCustomValues<BookingFormInput>,
): Promise<ActionResult<Booking>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  const parsed = bookingFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;
  const nights = nightsBetween(v.check_in, v.check_out);
  if (nights === null) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: { check_out: ["Check-out must be after check-in"] },
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "bookings",
      input.customValues,
      null,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("bookings")
      .insert({
        ...(custom.values && { custom_values: custom.values }),
        account_id: current.data.id,
        created_by: userId,
        property_id: v.property_id,
        guest_name: v.guest_name,
        guest_email: v.guest_email,
        guest_phone: v.guest_phone,
        check_in: v.check_in,
        check_out: v.check_out,
        nightly_rate_cents: v.nightly_rate,
        total_cents: v.total ?? nights * v.nightly_rate,
        guest_count: v.guest_count,
        status: v.status,
        notes: v.notes,
      })
      .select()
      .single();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "bookings", error);
      return failure ?? mutationError("createBooking", error);
    }

    revalidateBookings(data.id, data.property_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/bookings:createBooking]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function updateBooking(
  id: string,
  input: WithCustomValues<BookingFormInput>,
): Promise<ActionResult<Booking>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

  const parsed = bookingFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: fieldErrorsFromIssues(parsed.error.issues),
    };
  }
  const v = parsed.data;
  const nights = nightsBetween(v.check_in, v.check_out);
  if (nights === null) {
    return {
      ok: false,
      error: FIX_FIELDS,
      fieldErrors: { check_out: ["Check-out must be after check-in"] },
    };
  }

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: existingError } = await supabase
      .from("bookings")
      .select()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (existingError) return { ok: false, error: friendlyError("updateBooking", existingError) };
    if (!existing) return { ok: false, error: NOT_FOUND };

    const custom = await prepareCustomValues(
      supabase,
      current.data.id,
      "bookings",
      input.customValues,
      existing,
    );
    if (!custom.ok) return custom;

    const { data, error } = await supabase
      .from("bookings")
      .update({
        ...(custom.values && { custom_values: custom.values }),
        property_id: v.property_id,
        guest_name: v.guest_name,
        guest_email: v.guest_email,
        guest_phone: v.guest_phone,
        check_in: v.check_in,
        check_out: v.check_out,
        nightly_rate_cents: v.nightly_rate,
        total_cents: v.total ?? nights * v.nightly_rate,
        guest_count: v.guest_count,
        status: v.status,
        notes: v.notes,
      })
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) {
      const failure = await customValuesDbError(supabase, current.data.id, "bookings", error);
      return failure ?? mutationError("updateBooking", error);
    }
    if (!data) return { ok: false, error: NOT_FOUND };

    revalidateBookings(id, existing.property_id, data.property_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/bookings:updateBooking]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function deleteBooking(id: string): Promise<ActionResult<Booking>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;
    if (current.data.role !== "owner") return { ok: false, error: OWNERS_ONLY };
    if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("bookings")
      .delete()
      .eq("id", id)
      .eq("account_id", current.data.id)
      .select()
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError("deleteBooking", error) };
    // RLS silently filters non-owner deletes, so 0 rows means missing or not permitted.
    if (!data) return { ok: false, error: OWNERS_ONLY };

    revalidateBookings(id, data.property_id);
    return { ok: true, data };
  } catch (error) {
    console.error("[actions/bookings:deleteBooking]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getPropertyCalendar(
  propertyId: string,
  month?: string,
): Promise<ActionResult<PropertyCalendar>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };
  if (!z.uuid().safeParse(propertyId).success) return { ok: false, error: PROPERTY_NOT_FOUND };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const today = todayUtc();
    const shownMonth = month && MONTH_PATTERN.test(month) ? month : today.slice(0, 7);
    const { year, monthIndex } = parseMonth(shownMonth);
    const dayCount = daysInMonth(year, monthIndex);
    const monthStart = `${shownMonth}-01`;
    const nextMonth = monthString(year, monthIndex + 1);
    const prevMonth = monthString(year, monthIndex - 1);
    const nextMonthStart = `${nextMonth}-01`;

    const supabase = await createSupabaseServerClient();
    const { data: property, error: propertyError } = await supabase
      .from("properties")
      .select("id, name, property_type")
      .eq("id", propertyId)
      .eq("account_id", current.data.id)
      .maybeSingle();
    if (propertyError) {
      return { ok: false, error: friendlyError("getPropertyCalendar", propertyError) };
    }
    if (!property) return { ok: false, error: PROPERTY_NOT_FOUND };
    if (property.property_type !== "short_term_rental") {
      return { ok: false, error: NO_CALENDAR_MESSAGE };
    }

    const [bookingsResult, balancesResult, statsResult] = await Promise.all([
      supabase
        .from("bookings")
        .select()
        .eq("account_id", current.data.id)
        .eq("property_id", propertyId)
        .in("status", ["confirmed", "pending_payment"])
        .lt("check_in", nextMonthStart)
        .gt("check_out", monthStart)
        .order("check_in", { ascending: true }),
      supabase
        .rpc("booking_balances")
        .eq("account_id", current.data.id)
        .eq("property_id", propertyId),
      supabase.rpc("booking_month_stats", { p_month: monthStart }).eq("property_id", propertyId),
    ]);

    const { data: bookingRows, error: bookingsError } = bookingsResult;
    if (bookingsError) {
      return { ok: false, error: friendlyError("getPropertyCalendar", bookingsError) };
    }
    // Staff see unpaid online holds (labelled), but not ones whose hold already lapsed.
    const nowMs = Date.now();
    const visibleRows = bookingRows.filter(
      (b) =>
        b.status === "confirmed" ||
        (b.hold_expires_at !== null && Date.parse(b.hold_expires_at) > nowMs),
    );

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) {
      return { ok: false, error: friendlyError("getPropertyCalendar", balanceError) };
    }

    const { data: statRows, error: statsError } = statsResult;
    if (statsError) return { ok: false, error: friendlyError("getPropertyCalendar", statsError) };

    const hydrated = await hydrateBookings(supabase, current.data.id, visibleRows, balances);
    if (!hydrated.ok) return hydrated;
    const bookings = hydrated.data;

    const days: CalendarDay[] = [];
    for (let dayOfMonth = 1; dayOfMonth <= dayCount; dayOfMonth += 1) {
      const date = `${shownMonth}-${String(dayOfMonth).padStart(2, "0")}`;
      const stay = bookings.find((b) => b.check_in <= date && date < b.check_out);
      const leaving = bookings.find((b) => b.check_out === date);
      days.push({
        date,
        dayOfMonth,
        weekday: new Date(Date.UTC(year, monthIndex, dayOfMonth)).getUTCDay(),
        isToday: date === today,
        isPast: date < today,
        night: stay
          ? {
              bookingId: stay.id,
              guestName: stay.guest_name,
              isCheckIn: stay.check_in === date,
              pending: stay.status === "pending_payment",
            }
          : null,
        checkOut: leaving ? { bookingId: leaving.id, guestName: leaving.guest_name } : null,
      });
    }

    const statRow = statRows[0];
    const nightsBooked = statRow?.nights_booked ?? 0;
    const statsDays = statRow?.days_in_month ?? dayCount;

    return {
      ok: true,
      data: {
        property: { id: property.id, name: property.name },
        month: shownMonth,
        prevMonth,
        nextMonth,
        today,
        days,
        bookings,
        stats: {
          month: shownMonth,
          daysInMonth: statsDays,
          nightsBooked,
          occupancyPct: occupancy(nightsBooked, statsDays),
          revenueCents: statRow?.revenue_cents ?? 0,
        },
      },
    };
  } catch (error) {
    console.error("[actions/bookings:getPropertyCalendar]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}

export async function getBookingSummary(): Promise<ActionResult<BookingSummary>> {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Not signed in" };

  try {
    const current = await getCurrentAccount();
    if (!current.ok) return current;

    const today = todayUtc();
    const month = today.slice(0, 7);
    const horizon = addDaysUtc(today, 7);
    const supabase = await createSupabaseServerClient();

    const [propertiesResult, statsResult, upcomingResult, balancesResult] = await Promise.all([
      supabase
        .from("properties")
        .select("id, name")
        .eq("account_id", current.data.id)
        .eq("property_type", "short_term_rental")
        .neq("status", "sold"),
      supabase
        .rpc("booking_month_stats", { p_month: `${month}-01` })
        .eq("account_id", current.data.id),
      supabase
        .from("bookings")
        .select()
        .eq("account_id", current.data.id)
        .eq("status", "confirmed")
        .gte("check_in", today)
        .lte("check_in", horizon)
        .order("check_in", { ascending: true }),
      supabase.rpc("booking_balances").eq("account_id", current.data.id),
    ]);

    const { data: properties, error: propertiesError } = propertiesResult;
    if (propertiesError) {
      return { ok: false, error: friendlyError("getBookingSummary", propertiesError) };
    }
    const propertyById = new Map(properties.map((p) => [p.id, p]));

    const { data: statRows, error: statsError } = statsResult;
    if (statsError) return { ok: false, error: friendlyError("getBookingSummary", statsError) };

    let nightsBooked = 0;
    let revenueCents = 0;
    for (const row of statRows) {
      if (!propertyById.has(row.property_id)) continue;
      nightsBooked += row.nights_booked;
      revenueCents += row.revenue_cents;
    }
    const { year, monthIndex } = parseMonth(month);
    const availableNights = properties.length * daysInMonth(year, monthIndex);

    const { data: upcoming, error: upcomingError } = upcomingResult;
    if (upcomingError) {
      return { ok: false, error: friendlyError("getBookingSummary", upcomingError) };
    }

    const missingIds = [
      ...new Set(upcoming.map((b) => b.property_id).filter((id) => !propertyById.has(id))),
    ];
    const extraNames = new Map<string, string>();
    if (missingIds.length > 0) {
      const { data: extra, error: extraError } = await supabase
        .from("properties")
        .select("id, name")
        .eq("account_id", current.data.id)
        .in("id", missingIds);
      if (extraError) return { ok: false, error: friendlyError("getBookingSummary", extraError) };
      for (const p of extra) extraNames.set(p.id, p.name);
    }

    const upcomingCheckIns: UpcomingCheckIn[] = upcoming.map((b) => ({
      bookingId: b.id,
      propertyId: b.property_id,
      propertyName:
        propertyById.get(b.property_id)?.name ??
        extraNames.get(b.property_id) ??
        "Unknown property",
      guestName: b.guest_name,
      checkIn: b.check_in,
      checkOut: b.check_out,
      nights: nightsBetween(b.check_in, b.check_out) ?? 0,
    }));

    const { data: balances, error: balanceError } = balancesResult;
    if (balanceError) return { ok: false, error: friendlyError("getBookingSummary", balanceError) };

    let outstandingCents = 0;
    let outstandingCount = 0;
    for (const row of balances) {
      if (row.status !== "confirmed" || row.balance_due_cents <= 0) continue;
      outstandingCents += row.balance_due_cents;
      outstandingCount += 1;
    }

    return {
      ok: true,
      data: {
        month,
        shortTermPropertyCount: properties.length,
        nightsBooked,
        availableNights,
        occupancyPct: occupancy(nightsBooked, availableNights),
        revenueCents,
        upcomingCheckIns,
        outstandingCents,
        outstandingCount,
      },
    };
  } catch (error) {
    console.error("[actions/bookings:getBookingSummary]", error);
    return { ok: false, error: GENERIC_ERROR };
  }
}
