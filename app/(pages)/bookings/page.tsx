import Link from "next/link";
import { listBookings } from "@/actions/bookings";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingViewTabs } from "@/components/bookings/booking-view-tabs";
import { applyView, HeaderCells, RowCells, type Column } from "@/components/views/list-columns";
import { loadListView } from "@/components/views/load-list-view";
import { ViewSwitcher } from "@/components/views/view-switcher";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  THEAD,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";
import {
  BOOKING_VIEW_LABELS,
  bookingViewSchema,
  type BookingListItem,
} from "@/lib/validations/booking";

const COLUMNS: Record<string, Column<BookingListItem>> = {
  guest: {
    rowHeader: "font-normal",
    render: (b) => (
      <Link href={`/bookings/${b.id}`} className={ROW_LINK}>
        {b.guest_name}
      </Link>
    ),
    sort: (b) => b.guest_name,
  },
  property: { render: (b) => b.property.name, sort: (b) => b.property.name },
  check_in: { nowrap: true, render: (b) => formatDate(b.check_in), sort: (b) => b.check_in },
  check_out: { nowrap: true, render: (b) => formatDate(b.check_out), sort: (b) => b.check_out },
  nights: { numeric: true, render: (b) => b.nights, sort: (b) => b.nights },
  total: { numeric: true, render: (b) => formatCents(b.total_cents), sort: (b) => b.total_cents },
  paid: { numeric: true, render: (b) => formatCents(b.paidCents), sort: (b) => b.paidCents },
  balance_due: {
    numeric: true,
    render: (b) => formatCents(b.balanceDueCents),
    sort: (b) => b.balanceDueCents,
  },
  status: { render: (b) => <BookingStatusBadge status={b.status} />, sort: (b) => b.status },
};

export default async function BookingsPage({
  searchParams,
}: {
  // `view` is the Upcoming/Past/Cancelled tab here, so saved views use `saved`.
  searchParams: Promise<{ view?: string | string[]; saved?: string | string[] }>;
}) {
  const { view: rawView, saved: rawSaved } = await searchParams;
  const parsed = bookingViewSchema.safeParse(typeof rawView === "string" ? rawView : undefined);
  const view = parsed.success ? parsed.data : "upcoming";
  const [result, saved] = await Promise.all([
    listBookings(view),
    loadListView("bookings", rawSaved),
  ]);
  const { columns, rows } = applyView("bookings", COLUMNS, saved, result.ok ? result.data : []);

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

      <BookingViewTabs active={view} saved={typeof rawSaved === "string" ? rawSaved : undefined} />

      <ViewSwitcher path="/bookings" param="saved" keep={{ view }} saved={saved} />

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
                <HeaderCells columns={columns} />
              </tr>
            </thead>
            <tbody>
              {rows.map((booking) => (
                <tr key={booking.id} className={TR}>
                  <RowCells columns={columns} row={booking} />
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
