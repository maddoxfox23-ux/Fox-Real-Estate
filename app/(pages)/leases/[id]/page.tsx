import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { getLease } from "@/actions/leases";
import { createPayment, deletePayment, listPayments, updatePayment } from "@/actions/payments";
import { LeaseBalance } from "@/components/leases/lease-balance";
import { LeaseStatusBadge } from "@/components/leases/lease-status-badge";
import { PaymentForm } from "@/components/payments/payment-form";
import { PaymentHistory } from "@/components/payments/payment-history";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function LeaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [leaseResult, paymentsResult, account] = await Promise.all([
    getLease(id),
    listPayments(id),
    getCurrentAccount(),
  ]);
  if (!leaseResult.ok) notFound();
  const lease = leaseResult.data;
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{lease.property.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Tenant: {lease.tenant.full_name}</span>
            <LeaseStatusBadge status={lease.status} />
          </div>
        </div>
        <Link
          href={`/leases/${lease.id}/edit`}
          className={buttonVariants({ variant: "outline" })}
        >
          Edit lease
        </Link>
      </div>

      <section aria-label="Lease terms">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-muted-foreground">Monthly rent</dt>
            <dd className="font-medium">{formatCents(lease.monthly_rent_cents)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Due day</dt>
            <dd className="font-medium">Day {lease.due_day} of each month</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Term</dt>
            <dd className="font-medium">
              {formatDate(lease.start_date)} –{" "}
              {lease.end_date ? formatDate(lease.end_date) : "Open-ended"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Security deposit</dt>
            <dd className="font-medium">{formatCents(lease.security_deposit_cents)}</dd>
          </div>
        </dl>
        {lease.notes ? <p className="mt-4 text-sm">{lease.notes}</p> : null}
      </section>

      {lease.balance ? <LeaseBalance balance={lease.balance} /> : null}

      <section aria-label="Record payment" className="grid gap-3">
        <h2 className="text-lg font-semibold">Record payment</h2>
        <PaymentForm
          action={createPayment.bind(null, lease.id)}
          defaultPeriodMonth={lease.balance?.periodMonth}
        />
      </section>

      <section aria-label="Payment history" className="grid gap-3">
        <h2 className="text-lg font-semibold">Payment history</h2>
        {paymentsResult.ok ? (
          <PaymentHistory
            payments={paymentsResult.data}
            canDelete={isOwner}
            updateAction={updatePayment}
            deleteAction={deletePayment}
          />
        ) : (
          <ErrorCard title="We couldn't load payments" message={paymentsResult.error} />
        )}
      </section>
    </div>
  );
}
