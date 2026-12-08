import Link from "next/link";
import { listBookings } from "@/actions/bookings";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingViewTabs } from "@/components/bookings/booking-view-tabs";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD,
  TD_NUM,
  TH,
  THEAD,
  TH_NUM,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";
import { BOOKING_VIEW_LABELS, bookingViewSchema } from "@/lib/validations/booking";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view: rawView } = await searchParams;
  const parsed = bookingViewSchema.safeParse(typeof rawView === "string" ? rawView : undefined);
  const view = parsed.success ? parsed.data : "upcoming";
  const result = await listBookings(view);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Bookings"
        description="Short-term stays, payments and balances due."
        actions={
          <Link href="/bookings/new" className={buttonVariants()}>
            Add booking
          </Link>
        }
      />

      <BookingViewTabs active={view} />

      {!result.ok ? (
        <ErrorCard title="We couldn't load your bookings" message={result.error} />
      ) : result.data.length === 0 ? (
        <EmptyState
          title={`No ${BOOKING_VIEW_LABELS[view].toLowerCase()} bookings`}
          description="Add a booking to a short-term rental property to start tracking stays."
          actionHref="/bookings/new"
          actionLabel="Add a booking"
        />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[860px]`}>
            <caption className="sr-only">{BOOKING_VIEW_LABELS[view]} bookings</caption>
            <thead className={THEAD}>
              <tr>
                <th scope="col" className={TH}>Guest</th>
                <th scope="col" className={TH}>Property</th>
                <th scope="col" className={TH}>Check-in</th>
                <th scope="col" className={TH}>Check-out</th>
                <th scope="col" className={TH_NUM}>Nights</th>
                <th scope="col" className={TH_NUM}>Total</th>
                <th scope="col" className={TH_NUM}>Paid</th>
                <th scope="col" className={TH_NUM}>Balance due</th>
                <th scope="col" className={TH}>Status</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((booking) => (
                <tr key={booking.id} className={TR}>
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <Link href={`/bookings/${booking.id}`} className={ROW_LINK}>
                      {booking.guest_name}
                    </Link>
                  </th>
                  <td className={TD}>{booking.property.name}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(booking.check_in)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(booking.check_out)}</td>
                  <td className={TD_NUM}>{booking.nights}</td>
                  <td className={TD_NUM}>{formatCents(booking.total_cents)}</td>
                  <td className={TD_NUM}>{formatCents(booking.paidCents)}</td>
                  <td className={TD_NUM}>{formatCents(booking.balanceDueCents)}</td>
                  <td className={TD}>
                    <BookingStatusBadge status={booking.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
