import { notFound } from "next/navigation";
import { deleteTenant, getTenant, updateTenant } from "@/actions/tenants";
import { DeleteTenantButton } from "@/components/tenants/delete-tenant-button";
import { TenantForm } from "@/components/tenants/tenant-form";

export default async function EditTenantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await getTenant(id);
  if (!result.ok) notFound();
  const tenant = result.data;

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Edit tenant</h1>
        <DeleteTenantButton id={tenant.id} name={tenant.full_name} action={deleteTenant} />
      </div>
      <TenantForm action={updateTenant.bind(null, tenant.id)} tenant={tenant} />
    </div>
  );
}
