"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { TABLE, TD, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/lib/format";
import type { AdminMember } from "@/lib/validations/admin-types";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  members: AdminMember[];
  roles: Array<{ id: string; name: string }>;
  /** False when the viewer has no admin "update" permission. */
  canUpdate: boolean;
  action: (userId: string, roleId: string) => Promise<ActionResult<unknown>>;
};

export function MembersTable({ members, roles, canUpdate, action: rawAction }: Props) {
  const action = useReverifiedAction(rawAction);
  const router = useRouter();
  const [roleByUser, setRoleByUser] = useState<Record<string, string>>(() =>
    Object.fromEntries(members.map((m) => [m.userId, m.roleId ?? ""])),
  );
  // Re-sync from the server after router.refresh() delivers new members.
  const [syncedMembers, setSyncedMembers] = useState(members);
  if (syncedMembers !== members) {
    setSyncedMembers(members);
    setRoleByUser(Object.fromEntries(members.map((m) => [m.userId, m.roleId ?? ""])));
  }
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const items = roles.map((r) => ({ value: r.id, label: r.name }));

  const change = async (member: AdminMember, roleId: string) => {
    const previous = roleByUser[member.userId] ?? "";
    if (roleId === previous) return;
    setErrors((e) => ({ ...e, [member.userId]: "" }));
    setRoleByUser((r) => ({ ...r, [member.userId]: roleId }));
    setBusyUser(member.userId);
    try {
      const result = await action(member.userId, roleId);
      if (!result.ok) {
        setRoleByUser((r) => ({ ...r, [member.userId]: previous }));
        setErrors((e) => ({ ...e, [member.userId]: adminErrorMessage(result.error) }));
        return;
      }
      toast.success(`Role updated for ${member.fullName ?? member.email ?? "member"}`);
      router.refresh();
    } catch {
      setRoleByUser((r) => ({ ...r, [member.userId]: previous }));
      setErrors((e) => ({
        ...e,
        [member.userId]: "Something went wrong. Please try again.",
      }));
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <TableWrap>
      <table className={`${TABLE} min-w-[720px]`}>
        <caption className="sr-only">Members and their roles</caption>
        <thead className={THEAD}>
          <tr>
            <th scope="col" className={TH}>Person</th>
            <th scope="col" className={TH}>Email</th>
            <th scope="col" className={TH}>Role</th>
            <th scope="col" className={TH}>Joined</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => {
            const person = member.fullName ?? member.email ?? "Unnamed member";
            const selectId = `member-role-${member.userId}`;
            const hintId = `${selectId}-hint`;
            const error = errors[member.userId];
            const disabled = !canUpdate || member.isSelf || busyUser === member.userId;
            return (
              <tr key={member.userId} className={TR}>
                <th scope="row" className={`${TD} text-left font-medium`}>
                  {person}
                  {member.isSelf ? (
                    <Badge variant="outline" className="ml-2">
                      You
                    </Badge>
                  ) : null}
                </th>
                <td className={`${TD} break-all`}>{member.email ?? "—"}</td>
                <td className={TD}>
                  <div className="grid max-w-60 gap-1">
                    <Select
                      items={items}
                      value={roleByUser[member.userId] || null}
                      disabled={disabled}
                      onValueChange={(value) => {
                        if (value) void change(member, value);
                      }}
                    >
                      <SelectTrigger
                        id={selectId}
                        className="w-full"
                        aria-label={`Role for ${person}`}
                        aria-describedby={
                          member.isSelf || !canUpdate || error ? hintId : undefined
                        }
                        title={member.isSelf ? "You can't change your own role" : undefined}
                      >
                        <SelectValue placeholder={member.roleName || "Choose a role"} />
                      </SelectTrigger>
                      <SelectContent>
                        {items.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {error ? (
                      <p id={hintId} role="alert" className="text-xs text-destructive">
                        {error}
                      </p>
                    ) : member.isSelf ? (
                      <p id={hintId} className="text-xs text-muted-foreground">
                        You can&apos;t change your own role.
                      </p>
                    ) : !canUpdate ? (
                      <p id={hintId} className="text-xs text-muted-foreground">
                        View only.
                      </p>
                    ) : null}
                  </div>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{formatDate(member.joinedAt.slice(0, 10))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableWrap>
  );
}
