import Link from "next/link";
import { getPropertyCalendar } from "@/actions/bookings";
import { BookingCalendar } from "@/components/bookings/booking-calendar";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { EmptyState, ROW_LINK, TD, TD_NUM, TH, THEAD, TH_NUM, TR, TABLE, TableWrap } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate, formatMonth } from "@/lib/format";

export default async function PropertyCalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { id } = await params;
  const { month } = await searchParams;
  const result = await getPropertyCalendar(id, typeof month === "string" ? month : undefined);

  if (!result.ok) {
    return (
      <div className="grid gap-4">
        <PageHeader title="Booking calendar" />
        <ErrorCard title="We couldn't load this calendar" message={result.error} />
        <Link href="/dashboard" className={buttonVariants({ variant: "outline", className: "w-fit" })}>
          Back to dashboard
        </Link>
      </div>
    );
  }

  const cal = result.data;
  const monthLabel = formatMonth(`${cal.month}-01`);
  const prevLabel = formatMonth(`${cal.prevMonth}-01`);
  const nextLabel = formatMonth(`${cal.nextMonth}-01`);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={cal.property.name}
        description="Booking calendar. Select a free day to start a booking, or a booked day to open it."
        actions={
          <Link href={`/bookings/new?propertyId=${cal.property.id}`} className={buttonVariants()}>
            Add booking
          </Link>
        }
      />

      <div className="flex items-center justify-between gap-2 rounded-xl border bg-card p-2 shadow-sm">
        <Link
          href={`/properties/${cal.property.id}/calendar?month=${cal.prevMonth}`}
          className={buttonVariants({ variant: "outline" })}
          aria-label={`Previous month, ${prevLabel}`}
        >
          <span aria-hidden="true">&larr;</span> Previous
        </Link>
        <h2 className="text-center text-lg font-semibold tracking-tight" aria-live="polite">
          {monthLabel}
        </h2>
        <Link
          href={`/properties/${cal.property.id}/calendar?month=${cal.nextMonth}`}
          className={buttonVariants({ variant: "outline" })}
          aria-label={`Next month, ${nextLabel}`}
        >
          Next <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>

      <p className="text-sm text-muted-foreground">
        {cal.stats.nightsBooked} of {cal.stats.daysInMonth} nights booked ({cal.stats.occupancyPct}%
        occupancy), revenue {formatCents(cal.stats.revenueCents)}
      </p>

      <BookingCalendar propertyId={cal.property.id} monthLabel={monthLabel} days={cal.days} />

      <section aria-label="Bookings this month" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Bookings in {monthLabel}</h2>
        {cal.bookings.length === 0 ? (
          <EmptyState
            title="No bookings this month"
            description="Add a booking to see it on the calendar."
            actionHref={`/bookings/new?propertyId=${cal.property.id}`}
            actionLabel="Add booking"
          />
        ) : (
          <TableWrap>
            <table className={TABLE}>
              <caption className="sr-only">Bookings in {monthLabel}</caption>
              <thead className={THEAD}>
                <tr>
                  <th scope="col" className={TH}>Guest</th>
                  <th scope="col" className={TH}>Stay</th>
                  <th scope="col" className={TH_NUM}>Nights</th>
                  <th scope="col" className={TH_NUM}>Total</th>
                  <th scope="col" className={TH}>Status</th>
                </tr>
              </thead>
              <tbody>
                {cal.bookings.map((b) => (
                  <tr key={b.id} className={TR}>
                    <th scope="row" className={`${TD} text-left font-normal`}>
                      <Link href={`/bookings/${b.id}`} className={ROW_LINK}>
                        {b.guest_name}
                      </Link>
                    </th>
                    <td className={`${TD} whitespace-nowrap`}>
                      {formatDate(b.check_in)} to {formatDate(b.check_out)}
                    </td>
                    <td className={TD_NUM}>{b.nights}</td>
                    <td className={TD_NUM}>{formatCents(b.total_cents)}</td>
                    <td className={TD}>
                      <BookingStatusBadge status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </section>
    </div>
  );
}
