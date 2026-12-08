import { ensureAccount, getCurrentAccount, listMembers } from "@/actions/accounts";
import { createInvite, listInvites, revokeInvite } from "@/actions/invites";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { InviteForm } from "@/components/account/invite-form";
import { CopyLinkButton } from "@/components/account/copy-link-button";
import { RevokeInviteButton } from "@/components/account/revoke-invite-button";

function ErrorCard({ message }: { message: string }) {
  return (
    <Card role="alert">
      <CardHeader>
        <CardTitle>We couldn&apos;t load your account</CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

export default async function AccountPage() {
  const now = Date.now();
  const ensured = await ensureAccount();
  if (!ensured.ok) return <ErrorCard message={ensured.error} />;

  const account = await getCurrentAccount();
  if (!account.ok) return <ErrorCard message={account.error} />;

  const isOwner = account.data.role === "owner";
  const [members, invites] = await Promise.all([
    listMembers(),
    isOwner ? listInvites() : Promise.resolve(null),
  ]);
  const pendingInvites =
    invites && invites.ok ? invites.data.filter((invite) => invite.status === "pending") : [];

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{account.data.name}</h1>
        <p className="text-sm text-muted-foreground">
          Your role: {isOwner ? "Owner" : "Member"}
          {isOwner ? "" : " (read-only view)"}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent>
          {members.ok ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.data.map((member) => (
                  <TableRow key={member.userId}>
                    <TableCell>{member.fullName ?? "—"}</TableCell>
                    <TableCell>{member.email ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={member.role === "owner" ? "default" : "secondary"}>
                        {member.role === "owner" ? "Owner" : "Member"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p role="alert" className="text-sm text-destructive">
              {members.error}
            </p>
          )}
        </CardContent>
      </Card>

      {isOwner ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Invite someone</CardTitle>
              <CardDescription>
                Create an invite link and share it. Invites expire after a limited time. Invitees can switch
                between their portfolios from the navigation bar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <InviteForm action={createInvite} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pending invites</CardTitle>
            </CardHeader>
            <CardContent>
              {invites && !invites.ok ? (
                <p role="alert" className="text-sm text-destructive">
                  {invites.error}
                </p>
              ) : pendingInvites.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending invites.</p>
              ) : (
                <ul className="grid gap-3">
                  {pendingInvites.map((invite) => {
                    const expired = new Date(invite.expires_at).getTime() <= now;
                    return (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium">{invite.email}</p>
                        <p className="text-xs text-muted-foreground">
                          {invite.role === "owner" ? "Owner" : "Member"}
                          {expired ? "" : ` · /invite/${invite.token}`}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {expired ? (
                            <Badge variant="destructive">Expired</Badge>
                          ) : (
                            `Expires ${formatDate(invite.expires_at)}`
                          )}
                        </p>
                      </div>
                      <div className="flex items-start gap-2">
                        {expired ? null : <CopyLinkButton token={invite.token} />}
                        <RevokeInviteButton inviteId={invite.id} email={invite.email} action={revokeInvite} />
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
