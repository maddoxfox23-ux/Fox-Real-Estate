import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteRole, getRole, setRolePermissions, updateRole } from "@/actions/admin";
import { getBillingOverview } from "@/actions/billing";
import { RoleEditor } from "@/components/admin/role-editor";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import { planHasFeature } from "@/lib/validations/billing";

export const metadata: Metadata = { title: "Edit role" };

export default async function AdminRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAdmin();
  const result = await getRole(id);
  if (!result.ok) {
    if (result.error === "Role not found") notFound();
    return (
      <div className="grid gap-6">
        <PageHeader
          title="Edit role"
          actions={
            <Link href="/admin/roles" className={buttonVariants({ variant: "outline" })}>
              Back to roles
            </Link>
          }
        />
        <ErrorCard title="We couldn't load this role" message={result.error} />
      </div>
    );
  }
  const role = result.data;
  const billing = await getBillingOverview();
  // Built-in roles stay editable on every plan. Unknown plan counts as locked.
  const planLocked =
    !role.isSystem && !(billing.ok && planHasFeature(billing.data.plan, "customRoles"));

  return (
    <div className="grid gap-6">
      <PageHeader
        title={role.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant={role.isSystem ? "secondary" : "outline"}>
              {role.isSystem ? "Built-in" : "Custom"}
            </Badge>
            <span>
              {role.memberCount} {role.memberCount === 1 ? "member" : "members"} with this role
            </span>
          </span>
        }
        actions={
          <Link href="/admin/roles" className={buttonVariants({ variant: "outline" })}>
            Back to roles
          </Link>
        }
      />
      {planLocked ? (
        <UpgradeCard
          title="Custom roles"
          message="Editing this role needs the Portfolio plan. It keeps working for members who have it, and you can still delete it."
        />
      ) : null}
      <RoleEditor
        // A fresh editor per saved version keeps its edit state in step with the server.
        key={`${role.id}:${role.name}`}
        role={role}
        readOnly={!access.canUpdate}
        planLocked={planLocked}
        updateAction={updateRole}
        permissionsAction={setRolePermissions}
        deleteAction={deleteRole}
      />
    </div>
  );
}
