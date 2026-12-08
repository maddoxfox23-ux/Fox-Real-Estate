import { createTenant } from "@/actions/tenants";
import { TenantForm } from "@/components/tenants/tenant-form";

export default function NewTenantPage() {
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Add tenant</h1>
      <TenantForm action={createTenant} />
    </div>
  );
}
