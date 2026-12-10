import { notFound } from "next/navigation";
import { deleteTenant, getTenant, updateTenant } from "@/actions/tenants";
import { loadCustomFields } from "@/components/custom-fields/load-custom-fields";
import { PageHeader } from "@/components/layout/page-header";
import { DeleteTenantButton } from "@/components/tenants/delete-tenant-button";
import { TenantForm } from "@/components/tenants/tenant-form";

export default async function EditTenantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [result, customFields] = await Promise.all([getTenant(id), loadCustomFields("tenants")]);
  if (!result.ok) notFound();
  const tenant = result.data;

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Edit tenant"
        description={tenant.full_name}
        actions={<DeleteTenantButton id={tenant.id} name={tenant.full_name} action={deleteTenant} />}
      />
      <TenantForm action={updateTenant.bind(null, tenant.id)} tenant={tenant} customFields={customFields} />
    </div>
  );
}
