import { createLease } from "@/actions/leases";
import { listProperties } from "@/actions/properties";
import { listTenants } from "@/actions/tenants";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { LeaseForm } from "@/components/leases/lease-form";
import { ErrorCard } from "@/components/ui/error-card";

export default async function NewLeasePage({
  searchParams,
}: {
  searchParams: Promise<{ propertyId?: string | string[] }>;
}) {
  const { propertyId } = await searchParams;
  const [properties, tenants, customFields] = await Promise.all([
    listProperties(),
    listTenants(),
    loadCustomFields("leases"),
  ]);

  if (!properties.ok) {
    return <ErrorCard title="We couldn't load your properties" message={properties.error} />;
  }
  if (!tenants.ok) {
    return <ErrorCard title="We couldn't load your tenants" message={tenants.error} />;
  }

  const eligible = properties.data
    .filter((p) => p.property_type === "long_term_rental" && p.status !== "sold")
    .map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="grid gap-6">
      <PageHeader title="Add lease" description="Connect a tenant to a long-term rental and set the rent." />
      <LeaseForm
        action={createLease}
        customFields={customFields}
        properties={eligible}
        tenants={tenants.data.map((t) => ({ id: t.id, full_name: t.full_name }))}
        defaultPropertyId={typeof propertyId === "string" ? propertyId : undefined}
      />
    </div>
  );
}
