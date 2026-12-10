import { createTenant } from "@/actions/tenants";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { TenantForm } from "@/components/tenants/tenant-form";

export default async function NewTenantPage() {
  const customFields = await loadCustomFields("tenants");

  return (
    <div className="grid gap-6">
      <PageHeader title="Add tenant" description="Contact details for someone you rent to." />
      <TenantForm action={createTenant} customFields={customFields} />
    </div>
  );
}
