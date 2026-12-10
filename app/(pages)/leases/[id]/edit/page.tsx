import { notFound } from "next/navigation";
import { getCurrentAccount } from "@/actions/accounts";
import { deleteLease, getLease, updateLease } from "@/actions/leases";
import { listProperties } from "@/actions/properties";
import { listTenants } from "@/actions/tenants";
import { DeleteLeaseButton } from "@/components/leases/delete-lease-button";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { LeaseForm } from "@/components/leases/lease-form";
import { ErrorCard } from "@/components/ui/error-card";

export default async function EditLeasePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [leaseResult, properties, tenants, account, customFields] = await Promise.all([
    getLease(id),
    listProperties(),
    listTenants(),
    getCurrentAccount(),
    loadCustomFields("leases"),
  ]);
  if (!leaseResult.ok) notFound();
  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }
  if (!tenants.ok) {
    return <ErrorCard title="We couldn't load your tenants" message={tenants.error} />;
  }
  const lease = leaseResult.data;

  // Keep the lease's current property selectable even if it no longer qualifies.
  const eligible = properties.data
    .filter(
      (p) =>
        p.id === lease.property_id ||
        (p.property_type === "long_term_rental" && p.status !== "sold"),
    )
    .map((p) => ({ id: p.id, name: p.name }));

  const isOwner = account.ok && account.data.role === "owner";

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Edit lease"
        description={`${lease.property.name}, ${lease.tenant.full_name}`}
        actions={
          isOwner ? (
            <DeleteLeaseButton
              id={lease.id}
              label={`The lease for ${lease.property.name}`}
              action={deleteLease}
            />
          ) : null
        }
      />
      <LeaseForm
        action={updateLease.bind(null, lease.id)}
        properties={eligible}
        tenants={tenants.data.map((t) => ({ id: t.id, full_name: t.full_name }))}
        lease={lease}
        customFields={customFields}
      />
    </div>
  );
}
