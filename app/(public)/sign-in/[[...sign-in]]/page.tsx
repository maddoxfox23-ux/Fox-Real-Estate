import type { Metadata } from "next";
import { ClerkProvider, SignIn } from "@clerk/nextjs";
import { AuthShell, clerkAppearance } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <ClerkProvider>
      <AuthShell>
        <SignIn appearance={clerkAppearance} />
      </AuthShell>
    </ClerkProvider>
  );
}
