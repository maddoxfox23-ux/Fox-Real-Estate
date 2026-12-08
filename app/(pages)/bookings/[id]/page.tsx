import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { getBooking } from "@/actions/bookings";
import {
  createBookingPayment,
  deleteBookingPayment,
  listBookingPayments,
  updateBookingPayment,
} from "@/actions/booking-payments";
import { BookingPaymentForm } from "@/components/booking-payments/booking-payment-form";
import { BookingPaymentHistory } from "@/components/booking-payments/booking-payment-history";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [bookingResult, paymentsResult, account] = await Promise.all([
    getBooking(id),
    listBookingPayments(id),
    getCurrentAccount(),
  ]);
  if (!bookingResult.ok) notFound();
  const booking = bookingResult.data;
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{booking.guest_name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Link
              href={`/properties/${booking.property.id}/calendar`}
              className="underline underline-offset-4"
            >
              {booking.property.name}
            </Link>
            <BookingStatusBadge status={booking.status} />
          </div>
        </div>
        <Link href={`/bookings/${booking.id}/edit`} className={buttonVariants({ variant: "outline" })}>
          Edit booking
        </Link>
      </div>

      <section aria-label="Booking details">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Check-in</dt>
            <dd className="font-medium">{formatDate(booking.check_in)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Check-out</dt>
            <dd className="font-medium">{formatDate(booking.check_out)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Nights</dt>
            <dd className="font-medium">{booking.nights}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Guests</dt>
            <dd className="font-medium">{booking.guest_count}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Nightly rate</dt>
            <dd className="font-medium">{formatCents(booking.nightly_rate_cents)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Total</dt>
            <dd className="font-medium">{formatCents(booking.total_cents)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="font-medium">{formatCents(booking.paidCents)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Balance due</dt>
            <dd className="font-medium">{formatCents(booking.balanceDueCents)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium">{booking.guest_email ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Phone</dt>
            <dd className="font-medium">{booking.guest_phone ?? "—"}</dd>
          </div>
        </dl>
        {booking.notes ? <p className="mt-4 text-sm">{booking.notes}</p> : null}
      </section>

      <section aria-label="Record payment" className="grid gap-3">
        <h2 className="text-lg font-semibold">Record payment</h2>
        <BookingPaymentForm action={createBookingPayment.bind(null, booking.id)} />
      </section>

      <section aria-label="Payment history" className="grid gap-3">
        <h2 className="text-lg font-semibold">Payment history</h2>
        {paymentsResult.ok ? (
          <BookingPaymentHistory
            payments={paymentsResult.data}
            canDelete={isOwner}
            updateAction={updateBookingPayment}
            deleteAction={deleteBookingPayment}
          />
        ) : (
          <ErrorCard title="We couldn't load payments" message={paymentsResult.error} />
        )}
      </section>
    </div>
  );
}
