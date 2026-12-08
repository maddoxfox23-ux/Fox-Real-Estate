import Link from "next/link";
import { getPropertyCalendar } from "@/actions/bookings";
import { BookingCalendar } from "@/components/bookings/booking-calendar";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{cal.property.name}</h1>
          <p className="text-sm text-muted-foreground">Booking calendar</p>
        </div>
        <Link
          href={`/bookings/new?propertyId=${cal.property.id}`}
          className={buttonVariants()}
        >
          Add booking
        </Link>
      </div>

      <div className="flex items-center justify-between gap-4">
        <Link
          href={`/properties/${cal.property.id}/calendar?month=${cal.prevMonth}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Previous month, ${prevLabel}`}
        >
          Previous
        </Link>
        <h2 className="text-lg font-semibold" aria-live="polite">
          {monthLabel}
        </h2>
        <Link
          href={`/properties/${cal.property.id}/calendar?month=${cal.nextMonth}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-label={`Next month, ${nextLabel}`}
        >
          Next
        </Link>
      </div>

      <p className="text-sm text-muted-foreground">
        {cal.stats.nightsBooked} of {cal.stats.daysInMonth} nights booked ({cal.stats.occupancyPct}%
        occupancy), revenue {formatCents(cal.stats.revenueCents)}
      </p>

      <BookingCalendar propertyId={cal.property.id} monthLabel={monthLabel} days={cal.days} />

      <section aria-label="Bookings this month" className="grid gap-3">
        <h2 className="text-lg font-semibold">Bookings in {monthLabel}</h2>
        {cal.bookings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bookings this month.</p>
        ) : (
          <ul className="grid gap-2">
            {cal.bookings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <div>
                  <Link
                    href={`/bookings/${b.id}`}
                    className="font-medium underline underline-offset-4"
                  >
                    {b.guest_name}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    {formatDate(b.check_in)} to {formatDate(b.check_out)} ({b.nights} night
                    {b.nights === 1 ? "" : "s"})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span>{formatCents(b.total_cents)}</span>
                  <BookingStatusBadge status={b.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
