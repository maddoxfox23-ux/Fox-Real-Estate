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
import { cancelBookingWithRefund, getBookingEmailLog, getCancellationPreview } from "@/actions/booking-cancellation";
import { BookingEmailLog } from "@/components/bookings/booking-email-log";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { BookingPaymentForm } from "@/components/booking-payments/booking-payment-form";
import { BookingPaymentHistory } from "@/components/booking-payments/booking-payment-history";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { CustomFieldsDisplay } from "@/components/custom-fields/custom-fields-display";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [bookingResult, paymentsResult, account, emailLogResult, customFields] = await Promise.all([
    getBooking(id),
    listBookingPayments(id),
    getCurrentAccount(),
    getBookingEmailLog(id),
    loadCustomFields("bookings"),
  ]);
  if (!bookingResult.ok) notFound();
  const booking = bookingResult.data;
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-8">
      <PageHeader
        title={booking.guest_name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link
              href={`/properties/${booking.property.id}/calendar`}
              className="font-medium text-primary underline underline-offset-4"
            >
              {booking.property.name}
            </Link>
            <BookingStatusBadge status={booking.status} />
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/bookings/${booking.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit booking
            </Link>
            {booking.status === "confirmed" || booking.status === "pending_payment" ? (
              <CancelBookingDialog
                bookingId={booking.id}
                guestName={booking.guest_name}
                getPreview={getCancellationPreview}
                cancel={cancelBookingWithRefund}
              />
            ) : null}
          </div>
        }
      />

      {booking.status !== "confirmed" && booking.status !== "cancelled" ? (
        <p role="note" className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          {booking.status === "pending_payment"
            ? "Online booking awaiting payment. The dates are held for the guest and this booking confirms automatically once they pay."
            : "This online booking expired before payment was received. The dates are free again."}
        </p>
      ) : null}

      <section aria-label="Booking details" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Booking details</h2>
        <Card className="px-4 sm:px-5">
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
              <dd className="font-medium tabular-nums">{booking.nights}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Guests</dt>
              <dd className="font-medium tabular-nums">{booking.guest_count}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Nightly rate</dt>
              <dd className="font-medium tabular-nums">{formatCents(booking.nightly_rate_cents)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-medium tabular-nums">{formatCents(booking.total_cents)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Paid</dt>
              <dd className="font-medium tabular-nums">{formatCents(booking.paidCents)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Balance due</dt>
              <dd className="font-medium tabular-nums">{formatCents(booking.balanceDueCents)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="font-medium break-words">{booking.guest_email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="font-medium">{booking.guest_phone ?? "—"}</dd>
            </div>
          </dl>
          {booking.notes ? <p className="text-sm">{booking.notes}</p> : null}
        </Card>
      </section>

      <CustomFieldsDisplay defs={customFields.defs} values={booking.customValues} />

      <section aria-label="Record payment" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Record payment</h2>
        <Card className="px-4 sm:px-5">
          <BookingPaymentForm action={createBookingPayment.bind(null, booking.id)} />
        </Card>
      </section>

      <section aria-label="Payment history" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Payment history</h2>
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

      <section aria-label="Emails" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Emails</h2>
        {emailLogResult.ok ? (
          <BookingEmailLog entries={emailLogResult.data} />
        ) : (
          <ErrorCard title="We couldn't load the email log" message={emailLogResult.error} />
        )}
      </section>
    </div>
  );
}
