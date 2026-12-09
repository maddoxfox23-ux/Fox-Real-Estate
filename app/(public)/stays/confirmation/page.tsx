import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getBookingConfirmation } from "@/actions/public-checkout";
import { ConfirmationRefresher } from "@/components/stays/confirmation-refresher";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatCents, formatDate } from "@/lib/format";
import type { BookingConfirmation } from "@/lib/validations/checkout";

export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

// Always read fresh status; never cache a confirmation.
export const dynamic = "force-dynamic";

/** "15:00" or "15:00:00" -> "3:00 PM". */
function formatTime(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${suffix}`;
}

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : (value?.[0] ?? "");
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 px-4 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <div className="grid gap-2 text-sm text-muted-foreground">{children}</div>
    </Card>
  );
}

function Summary({ booking }: { booking: BookingConfirmation }) {
  const subtotal = booking.nightlyRateCents * booking.nights;
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-muted-foreground">Stay</dt>
        <dd className="font-medium">{booking.propertyTitle}</dd>
        <dd className="text-muted-foreground">
          {booking.city}, {booking.state}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Guests</dt>
        <dd className="font-medium tabular-nums">{booking.guests}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Check-in</dt>
        <dd className="font-medium">{formatDate(booking.checkIn)}</dd>
        <dd className="text-muted-foreground">from {formatTime(booking.checkInTime)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Check-out</dt>
        <dd className="font-medium">{formatDate(booking.checkOut)}</dd>
        <dd className="text-muted-foreground">by {formatTime(booking.checkOutTime)}</dd>
      </div>
      <div className="grid gap-1 border-t pt-3 sm:col-span-2">
        <div className="flex justify-between gap-3">
          <dt>
            {formatCents(booking.nightlyRateCents)} x {booking.nights} {booking.nights === 1 ? "night" : "nights"}
          </dt>
          <dd className="tabular-nums">{formatCents(subtotal)}</dd>
        </div>
        {booking.cleaningFeeCents > 0 ? (
          <div className="flex justify-between gap-3">
            <dt>Cleaning fee</dt>
            <dd className="tabular-nums">{formatCents(booking.cleaningFeeCents)}</dd>
          </div>
        ) : null}
        {booking.taxCents > 0 ? (
          <div className="flex justify-between gap-3">
            <dt>Taxes</dt>
            <dd className="tabular-nums">{formatCents(booking.taxCents)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatCents(booking.totalCents)}</dd>
        </div>
      </div>
    </dl>
  );
}

export default async function ConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string | string[]; session_id?: string | string[] }>;
}) {
  const params = await searchParams;
  const bookingId = first(params.booking);
  const sessionId = first(params.session_id);

  const result =
    bookingId && sessionId ? await getBookingConfirmation(bookingId, sessionId) : null;
  const booking = result && result.ok ? result.data : null;

  const backLink = (
    <Link href="/stays" className={buttonVariants({ variant: "outline", className: "w-fit" })}>
      Back to all stays
    </Link>
  );

  if (!booking) {
    return (
      <div className="mx-auto grid max-w-2xl gap-4">
        <Message title="We couldn't find that booking">
          <p>
            The link may be incomplete or out of date. If you just paid, please check your
            payment receipt from Stripe, or contact the host.
          </p>
        </Message>
        {backLink}
      </div>
    );
  }

  if (booking.status === "pending_payment") {
    return (
      <div className="mx-auto grid max-w-2xl gap-4">
        <ConfirmationRefresher />
        <Message title="We're confirming your payment">
          <p role="status">
            This usually takes a few seconds. This page updates by itself, so please keep it open.
          </p>
          <p>
            {booking.propertyTitle}, {formatDate(booking.checkIn)} to {formatDate(booking.checkOut)}
          </p>
          <p>
            Still waiting after a minute? Don&apos;t pay again. Refresh this page or contact the host.
          </p>
        </Message>
        {backLink}
      </div>
    );
  }

  if (booking.status === "expired" || booking.status === "cancelled") {
    return (
      <div className="mx-auto grid max-w-2xl gap-4">
        <Message
          title={booking.status === "expired" ? "Your hold expired" : "This booking was cancelled"}
        >
          <p>
            {booking.status === "expired"
              ? "We held these dates for 30 minutes but didn't receive payment, so they have been released."
              : "These dates are no longer reserved for you."}
          </p>
          <p>
            {booking.propertyTitle}, {formatDate(booking.checkIn)} to {formatDate(booking.checkOut)}
          </p>
          <p>If the dates are still free you are welcome to book again.</p>
        </Message>
        {backLink}
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <Card className="gap-4 px-4 sm:px-6">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Thank you, {booking.guestFirstName}. You&apos;re booked!
          </h1>
          <p className="text-sm text-muted-foreground">
            Your payment went through and your dates are confirmed. A confirmation email is on its
            way to the address you provided. Check your spam folder if you don&apos;t see it.
          </p>
        </div>
        <Summary booking={booking} />
      </Card>
      {backLink}
    </div>
  );
}
