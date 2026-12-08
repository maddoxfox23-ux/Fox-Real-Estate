import { acceptInvite } from "@/actions/invites";
import { AcceptInviteButton } from "@/components/account/accept-invite-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { acceptInviteSchema } from "@/lib/validations/account";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const valid = acceptInviteSchema.safeParse({ token }).success;

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <CardHeader>
          <CardTitle>{valid ? "Join this portfolio" : "Invalid invite link"}</CardTitle>
          <CardDescription>
            {valid
              ? "You have been invited to collaborate on a real estate portfolio."
              : "This invite link is not valid. Ask the portfolio owner for a new one."}
          </CardDescription>
        </CardHeader>
        {valid ? (
          <CardContent>
            <AcceptInviteButton token={token} action={acceptInvite} />
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
