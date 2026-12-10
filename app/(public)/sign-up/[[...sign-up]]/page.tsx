import type { Metadata } from "next";
import Link from "next/link";
import { ClerkProvider } from "@clerk/nextjs";
import { AuthShell } from "@/components/auth/auth-shell";
import { PlanSignUp } from "@/components/auth/plan-sign-up";
import { subscriptionCheckoutSchema } from "@/lib/validations/billing";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const choice = subscriptionCheckoutSchema.safeParse(await searchParams);
  return (
    <ClerkProvider>
      <AuthShell
        footnote={
          <>
            By creating an account you confirm you are 18 or older and agree to the{" "}
            <Link href="/terms" target="_blank" className="underline underline-offset-4">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" className="underline underline-offset-4">
              Privacy Policy
            </Link>
            .
          </>
        }
      >
        <PlanSignUp choice={choice.success ? choice.data : null} />
      </AuthShell>
    </ClerkProvider>
  );
}
