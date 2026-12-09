import type { Metadata } from "next";
import { ClerkProvider, SignUp } from "@clerk/nextjs";
import { AuthShell, clerkAppearance } from "@/components/auth/auth-shell";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <ClerkProvider>
      <AuthShell>
        <SignUp appearance={clerkAppearance} />
      </AuthShell>
    </ClerkProvider>
  );
}
