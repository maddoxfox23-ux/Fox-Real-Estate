import type { Metadata } from "next";
import Link from "next/link";
import { createRole, listRoles } from "@/actions/admin";
import { ReadOnlyNotice } from "@/components/admin/admin-shared";
import { CreateRoleDialog } from "@/components/admin/create-role-dialog";
import {
  EmptyState,
  ROW_LINK,
  TABLE,
  TD,
  TD_NUM,
  TH,
  THEAD,
  TH_NUM,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Roles & permissions" };

export default async function AdminRolesPage() {
  const access = await requireAdmin();
  const roles = await listRoles();

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Roles & permissions"
        description="A role decides what a member can see and change. Give each member the role that fits their job."
        actions={
          roles.ok ? (
            <CreateRoleDialog
              roles={roles.data.map((r) => ({ id: r.id, name: r.name }))}
              disabled={!access.canUpdate}
              action={createRole}
            />
          ) : null
        }
      />

      {!access.canUpdate ? <ReadOnlyNotice /> : null}

      {!roles.ok ? (
        <ErrorCard title="We couldn't load the roles" message={roles.error} />
      ) : roles.data.length === 0 ? (
        <EmptyState title="No roles yet" description="Create a role to start giving members access." />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[640px]`}>
            <caption className="sr-only">Roles</caption>
            <thead className={THEAD}>
              <tr>
                <th scope="col" className={TH}>Name</th>
                <th scope="col" className={TH}>Description</th>
                <th scope="col" className={TH}>Type</th>
                <th scope="col" className={TH_NUM}>Members</th>
              </tr>
            </thead>
            <tbody>
              {roles.data.map((role) => (
                <tr key={role.id} className={TR}>
                  <th scope="row" className={`${TD} text-left`}>
                    <Link href={`/admin/roles/${role.id}`} className={ROW_LINK}>
                      {role.name}
                    </Link>
                  </th>
                  <td className={`${TD} text-muted-foreground`}>{role.description || "—"}</td>
                  <td className={TD}>
                    {role.isSystem ? (
                      <Badge variant="secondary">Built-in</Badge>
                    ) : (
                      <Badge variant="outline">Custom</Badge>
                    )}
                  </td>
                  <td className={TD_NUM}>{role.memberCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </div>
  );
}
