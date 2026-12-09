import { ensureAccount, getCurrentAccount, listMembers } from "@/actions/accounts";
import { createInvite, listInvites, revokeInvite } from "@/actions/invites";
import { getAccountBookingSettings, saveAccountBookingSettings } from "@/actions/booking-settings";
import { BookingNotificationsForm } from "@/components/account/booking-notifications-form";
import { PageHeader } from "@/components/layout/page-header";
import { TABLE, TD, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { InviteForm } from "@/components/account/invite-form";
import { CopyLinkButton } from "@/components/account/copy-link-button";
import { RevokeInviteButton } from "@/components/account/revoke-invite-button";
import { cn } from "@/lib/utils";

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
  const [members, invites, bookingSettings] = await Promise.all([
    listMembers(),
    isOwner ? listInvites() : Promise.resolve(null),
    isOwner ? getAccountBookingSettings() : Promise.resolve(null),
  ]);
  const pendingInvites =
    invites && invites.ok ? invites.data.filter((invite) => invite.status === "pending") : [];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={account.data.name}
        description={`Your role: ${isOwner ? "Owner" : "Member"}${isOwner ? "" : " (read-only view)"}`}
      />

      <section aria-label="Members" className="grid gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Members</h2>
        {members.ok ? (
          <TableWrap>
            <table className={`${TABLE} min-w-[520px]`}>
              <caption className="sr-only">Members of {account.data.name}</caption>
              <thead className={THEAD}>
                <tr>
                  <th scope="col" className={TH}>Name</th>
                  <th scope="col" className={TH}>Email</th>
                  <th scope="col" className={TH}>Role</th>
                </tr>
              </thead>
              <tbody>
                {members.data.map((member) => (
                  <tr key={member.userId} className={TR}>
                    <th scope="row" className={`${TD} text-left font-medium`}>
                      {member.fullName ?? "—"}
                    </th>
                    <td className={TD}>{member.email ?? "—"}</td>
                    <td className={TD}>
                      <Badge variant={member.role === "owner" ? "default" : "secondary"}>
                        {member.role === "owner" ? "Owner" : "Member"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <p role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
            {members.error}
          </p>
        )}
      </section>

      {isOwner ? (
        <>
          <section aria-label="Booking notifications and privacy" className="grid gap-3">
            <div className="grid gap-1">
              <h2 className="text-lg font-semibold tracking-tight">Booking notifications &amp; privacy</h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Choose how you hear about new bookings and how long guest details are kept.
              </p>
            </div>
            {bookingSettings && bookingSettings.ok ? (
              <Card className="max-w-2xl px-4 sm:px-5">
                <BookingNotificationsForm
                  settings={bookingSettings.data}
                  action={saveAccountBookingSettings}
                />
              </Card>
            ) : (
              <p role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
                {bookingSettings && !bookingSettings.ok ? bookingSettings.error : "Settings unavailable."}
              </p>
            )}
          </section>

          <section aria-label="Invite someone" className="grid gap-3">
            <div className="grid gap-1">
              <h2 className="text-lg font-semibold tracking-tight">Invite someone</h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                Create an invite link and share it. Invites expire after a limited time. Invitees can
                switch between their portfolios from the navigation bar.
              </p>
            </div>
            <Card className="max-w-2xl px-4 sm:px-5">
              <InviteForm action={createInvite} />
            </Card>
          </section>

          <section aria-label="Pending invites" className="grid gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Pending invites</h2>
            {invites && !invites.ok ? (
              <p role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
                {invites.error}
              </p>
            ) : pendingInvites.length === 0 ? (
              <p className="max-w-2xl rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">
                No pending invites. Use the form above to invite someone.
              </p>
            ) : (
              <ul className="grid max-w-2xl overflow-hidden rounded-xl border bg-card shadow-sm">
                {pendingInvites.map((invite) => {
                  const expired = new Date(invite.expires_at).getTime() <= now;
                  return (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 first:border-t-0 even:bg-muted/30"
                    >
                      <div className="min-w-0">
                        <p className="break-all text-sm font-medium">{invite.email}</p>
                        <p className="break-all text-xs text-muted-foreground">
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
          </section>
        </>
      ) : null}
    </div>
  );
}
