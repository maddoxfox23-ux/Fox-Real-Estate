import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { getLease } from "@/actions/leases";
import { createPayment, deletePayment, listPayments, updatePayment } from "@/actions/payments";
import { CustomFieldsDisplay } from "@/components/custom-fields/custom-fields-display";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { LeaseBalance } from "@/components/leases/lease-balance";
import { LeaseStatusBadge } from "@/components/leases/lease-status-badge";
import { PaymentForm } from "@/components/payments/payment-form";
import { PaymentHistory } from "@/components/payments/payment-history";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { formatCents, formatDate } from "@/lib/format";

export default async function LeaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [leaseResult, paymentsResult, account, customFields] = await Promise.all([
    getLease(id),
    listPayments(id),
    getCurrentAccount(),
    loadCustomFields("leases"),
  ]);
  if (!leaseResult.ok) notFound();
  const lease = leaseResult.data;
  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-8">
      <PageHeader
        title={lease.property.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>Tenant: {lease.tenant.full_name}</span>
            <LeaseStatusBadge status={lease.status} />
          </span>
        }
        actions={
          <Link href={`/leases/${lease.id}/edit`} className={buttonVariants({ variant: "outline" })}>
            Edit lease
          </Link>
        }
      />

      <section aria-label="Lease terms" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Lease terms</h2>
        <Card className="px-4 sm:px-5">
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Monthly rent</dt>
              <dd className="font-medium tabular-nums">{formatCents(lease.monthly_rent_cents)}</dd>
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
              <dd className="font-medium tabular-nums">{formatCents(lease.security_deposit_cents)}</dd>
            </div>
          </dl>
          {lease.notes ? <p className="text-sm">{lease.notes}</p> : null}
        </Card>
      </section>

      <CustomFieldsDisplay defs={customFields.defs} values={lease.customValues} />

      {lease.balance ? <LeaseBalance balance={lease.balance} /> : null}

      <section aria-label="Record payment" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Record payment</h2>
        <Card className="px-4 sm:px-5">
          <PaymentForm
            action={createPayment.bind(null, lease.id)}
            defaultPeriodMonth={lease.balance?.periodMonth}
          />
        </Card>
      </section>

      <section aria-label="Payment history" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Payment history</h2>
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
