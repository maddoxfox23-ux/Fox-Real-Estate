import Link from "next/link";
import { listBookings } from "@/actions/bookings";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingViewTabs } from "@/components/bookings/booking-view-tabs";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Bookings</h1>
        <Link href="/bookings/new" className={buttonVariants()}>
          Add booking
        </Link>
      </div>

      <BookingViewTabs active={view} />

      {!result.ok ? (
        <ErrorCard title="We couldn't load your bookings" message={result.error} />
      ) : result.data.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No {BOOKING_VIEW_LABELS[view].toLowerCase()} bookings</CardTitle>
            <CardDescription>
              Add a booking to a short-term rental property to start tracking stays.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/bookings/new" className={buttonVariants({ variant: "outline" })}>
              Add a booking
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">{BOOKING_VIEW_LABELS[view]} bookings</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Guest</th>
                <th scope="col" className="px-4 py-2 font-medium">Property</th>
                <th scope="col" className="px-4 py-2 font-medium">Check-in</th>
                <th scope="col" className="px-4 py-2 font-medium">Check-out</th>
                <th scope="col" className="px-4 py-2 font-medium">Nights</th>
                <th scope="col" className="px-4 py-2 font-medium">Total</th>
                <th scope="col" className="px-4 py-2 font-medium">Paid</th>
                <th scope="col" className="px-4 py-2 font-medium">Balance due</th>
                <th scope="col" className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((booking) => (
                <tr key={booking.id} className="border-t">
                  <td className="px-4 py-2 font-medium">
                    <Link href={`/bookings/${booking.id}`} className="underline-offset-4 hover:underline">
                      {booking.guest_name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{booking.property.name}</td>
                  <td className="px-4 py-2">{formatDate(booking.check_in)}</td>
                  <td className="px-4 py-2">{formatDate(booking.check_out)}</td>
                  <td className="px-4 py-2">{booking.nights}</td>
                  <td className="px-4 py-2">{formatCents(booking.total_cents)}</td>
                  <td className="px-4 py-2">{formatCents(booking.paidCents)}</td>
                  <td className="px-4 py-2">{formatCents(booking.balanceDueCents)}</td>
                  <td className="px-4 py-2">
                    <BookingStatusBadge status={booking.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
