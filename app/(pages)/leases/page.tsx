import Link from "next/link";
import { listLeases } from "@/actions/leases";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD,
  TD_ACTIONS,
  TD_NUM,
  TH,
  THEAD,
  TH_NUM,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { LeaseStatusBadge, OverdueBadge } from "@/components/leases/lease-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents } from "@/lib/format";

export default async function LeasesPage() {
  const result = await listLeases();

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
                <th scope="col" className={TH}>Property</th>
                <th scope="col" className={TH}>Tenant</th>
                <th scope="col" className={TH_NUM}>Rent</th>
                <th scope="col" className={TH}>Status</th>
                <th scope="col" className={TH_NUM}>Paid / due this month</th>
                <th scope="col" className={TH_NUM}>Outstanding</th>
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((lease) => (
                <tr key={lease.id} className={TR}>
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <Link href={`/leases/${lease.id}`} className={ROW_LINK}>
                      {lease.property.name}
                    </Link>
                  </th>
                  <td className={TD}>{lease.tenant.full_name}</td>
                  <td className={TD_NUM}>{formatCents(lease.monthly_rent_cents)}</td>
                  <td className={TD}>
                    <div className="flex flex-wrap items-center gap-1">
                      <LeaseStatusBadge status={lease.status} />
                      {lease.balance?.isOverdue ? <OverdueBadge /> : null}
                    </div>
                  </td>
                  <td className={TD_NUM}>
                    {lease.balance
                      ? `${formatCents(lease.balance.paidThisMonthCents)} / ${formatCents(lease.balance.rentDueThisMonthCents)}`
                      : "—"}
                  </td>
                  <td className={TD_NUM}>
                    {lease.balance ? formatCents(lease.balance.outstandingCents) : "—"}
                  </td>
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
