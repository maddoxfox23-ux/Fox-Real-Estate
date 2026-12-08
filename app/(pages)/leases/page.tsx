import Link from "next/link";
import { listLeases } from "@/actions/leases";
import { LeaseStatusBadge, OverdueBadge } from "@/components/leases/lease-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents } from "@/lib/format";

export default async function LeasesPage() {
  const result = await listLeases();

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Leases</h1>
        <Link href="/leases/new" className={buttonVariants()}>
          Add lease
        </Link>
      </div>

      {!result.ok ? (
        <ErrorCard title="We couldn't load your leases" message={result.error} />
      ) : result.data.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No leases yet</CardTitle>
            <CardDescription>
              Add a lease to a long-term rental property to start tracking rent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/leases/new" className={buttonVariants({ variant: "outline" })}>
              Add your first lease
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <caption className="sr-only">Leases</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Property</th>
                <th scope="col" className="px-4 py-2 font-medium">Tenant</th>
                <th scope="col" className="px-4 py-2 font-medium">Rent</th>
                <th scope="col" className="px-4 py-2 font-medium">Status</th>
                <th scope="col" className="px-4 py-2 font-medium">Paid / due this month</th>
                <th scope="col" className="px-4 py-2 font-medium">Outstanding</th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((lease) => (
                <tr key={lease.id} className="border-t">
                  <td className="px-4 py-2 font-medium">
                    <Link href={`/leases/${lease.id}`} className="underline-offset-4 hover:underline">
                      {lease.property.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{lease.tenant.full_name}</td>
                  <td className="px-4 py-2">{formatCents(lease.monthly_rent_cents)}</td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <LeaseStatusBadge status={lease.status} />
                      {lease.balance?.isOverdue ? <OverdueBadge /> : null}
                    </div>
                  </td>
                  <td className="px-4 py-2">
                    {lease.balance
                      ? `${formatCents(lease.balance.paidThisMonthCents)} / ${formatCents(lease.balance.rentDueThisMonthCents)}`
                      : "—"}
                  </td>
                  <td className="px-4 py-2">
                    {lease.balance ? formatCents(lease.balance.outstandingCents) : "—"}
                  </td>
                  <td className="px-4 py-2 text-right">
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
        </div>
      )}
    </div>
  );
}
