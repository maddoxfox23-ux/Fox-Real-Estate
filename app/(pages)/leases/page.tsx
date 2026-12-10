import Link from "next/link";
import { listLeases } from "@/actions/leases";
import { applyView, HeaderCells, RowCells, type Column } from "@/components/views/list-columns";
import { loadListView } from "@/components/views/load-list-view";
import { ViewSwitcher } from "@/components/views/view-switcher";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD_ACTIONS,
  TH,
  THEAD,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { LeaseStatusBadge, OverdueBadge } from "@/components/leases/lease-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents } from "@/lib/format";
import type { LeaseListItem } from "@/lib/validations/lease";

const COLUMNS: Record<string, Column<LeaseListItem>> = {
  property: {
    rowHeader: "font-normal",
    render: (lease) => (
      <Link href={`/leases/${lease.id}`} className={ROW_LINK}>
        {lease.property.name}
      </Link>
    ),
    sort: (lease) => lease.property.name,
  },
  tenant: { render: (lease) => lease.tenant.full_name, sort: (lease) => lease.tenant.full_name },
  rent: {
    numeric: true,
    render: (lease) => formatCents(lease.monthly_rent_cents),
    sort: (lease) => lease.monthly_rent_cents,
  },
  status: {
    render: (lease) => (
      <div className="flex flex-wrap items-center gap-1">
        <LeaseStatusBadge status={lease.status} />
        {lease.balance?.isOverdue ? <OverdueBadge /> : null}
      </div>
    ),
    sort: (lease) => lease.status,
  },
  paid_due: {
    numeric: true,
    render: (lease) =>
      lease.balance
        ? `${formatCents(lease.balance.paidThisMonthCents)} / ${formatCents(lease.balance.rentDueThisMonthCents)}`
        : "—",
    sort: (lease) => lease.balance?.paidThisMonthCents,
  },
  outstanding: {
    numeric: true,
    render: (lease) => (lease.balance ? formatCents(lease.balance.outstandingCents) : "—"),
    sort: (lease) => lease.balance?.outstandingCents,
  },
};

export default async function LeasesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { view } = await searchParams;
  const [result, saved] = await Promise.all([listLeases(), loadListView("leases", view)]);
  const { columns, rows } = applyView("leases", COLUMNS, saved, result.ok ? result.data : []);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Leases"
        description="Long-term rentals, rent due and what has been paid this month."
        actions={
          <Link href="/leases/new" className={buttonVariants()}>
            Add lease
          </Link>
        }
      />

      <ViewSwitcher path="/leases" saved={saved} />

      {!result.ok ? (
        <ErrorCard title="We couldn't load your leases" message={result.error} />
      ) : result.data.length === 0 ? (
        <EmptyState
          title="No leases yet"
          description="Add a lease to a long-term rental property to start tracking rent."
          actionHref="/leases/new"
          actionLabel="Add your first lease"
        />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[820px]`}>
            <caption className="sr-only">Leases</caption>
            <thead className={THEAD}>
              <tr>
                <HeaderCells columns={columns} />
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lease) => (
                <tr key={lease.id} className={TR}>
                  <RowCells columns={columns} row={lease} />
                  <td className={TD_ACTIONS}>
                    <Link
                      href={`/leases/${lease.id}/edit`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      aria-label={`Edit lease for ${lease.property.name}`}
                    >
                      Edit
                    </Link>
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
