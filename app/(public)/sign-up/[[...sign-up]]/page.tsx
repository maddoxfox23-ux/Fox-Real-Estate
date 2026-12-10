import type { Metadata } from "next";
import Link from "next/link";
import { ClerkProvider, SignUp } from "@clerk/nextjs";
import { AuthShell, clerkAppearance } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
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
        <SignUp appearance={clerkAppearance} />
      </AuthShell>
    </ClerkProvider>
  );
}
