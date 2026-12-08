import { createTenant } from "@/actions/tenants";
import { PageHeader } from "@/components/layout/page-header";
import { TenantForm } from "@/components/tenants/tenant-form";

export default function NewTenantPage() {
  return (
    <div className="grid gap-6">
      <PageHeader title="Add tenant" description="Contact details for someone you rent to." />
      <TenantForm action={createTenant} />
    </div>
  );
}
