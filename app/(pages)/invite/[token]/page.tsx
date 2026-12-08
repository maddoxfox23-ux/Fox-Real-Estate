import type { Metadata } from "next";
import { acceptInvite } from "@/actions/invites";
import { AcceptInviteButton } from "@/components/account/accept-invite-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { acceptInviteSchema } from "@/lib/validations/account";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const valid = acceptInviteSchema.safeParse({ token }).success;

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <p className="text-lg font-semibold tracking-tight text-primary">Portfolio</p>
          <CardTitle className="text-xl">
            <h1>{valid ? "Join this portfolio" : "Invalid invite link"}</h1>
          </CardTitle>
          <CardDescription>
            {valid
              ? "You have been invited to collaborate on a real estate portfolio."
              : "This invite link is not valid. Ask the portfolio owner for a new one."}
          </CardDescription>
        </CardHeader>
        {valid ? (
          <CardContent className="flex justify-center">
            <AcceptInviteButton token={token} action={acceptInvite} />
          </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
