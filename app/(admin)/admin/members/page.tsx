import type { Metadata } from "next";
import { listMembers, listRoles, setMemberRole } from "@/actions/admin";
import { ReadOnlyNotice } from "@/components/admin/admin-shared";
import { MembersTable } from "@/components/admin/members-table";
import { EmptyState } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";

export const metadata: Metadata = { title: "Members" };

export default async function AdminMembersPage() {
  const access = await requireAdmin();
  const [members, roles] = await Promise.all([listMembers(), listRoles()]);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Members"
        description="Everyone with access to this account, and the role each person has. An account always needs at least one Owner."
      />

      {!access.canUpdate ? <ReadOnlyNotice /> : null}

      {!members.ok ? (
        <ErrorCard title="We couldn't load the members" message={members.error} />
      ) : !roles.ok ? (
        <ErrorCard title="We couldn't load the roles" message={roles.error} />
      ) : members.data.length === 0 ? (
        <EmptyState title="No members yet" description="Invite people from the Account page." />
      ) : (
        <MembersTable
          members={members.data}
          roles={roles.data.map((r) => ({ id: r.id, name: r.name }))}
          canUpdate={access.canUpdate}
          action={setMemberRole}
        />
      )}
    </div>
  );
}
