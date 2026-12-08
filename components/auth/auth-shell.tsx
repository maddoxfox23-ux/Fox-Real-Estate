import type { ReactNode } from "react";
import Link from "next/link";

/** Clerk theme variables approximating the app primary (oklch 0.45 0.18 260). */
export const clerkAppearance = {
  variables: {
    colorPrimary: "#2a4aab",
    colorText: "#14192b",
    colorTextSecondary: "#586078",
    colorBackground: "#ffffff",
    borderRadius: "0.625rem",
  },
};

/** Centered auth layout: brand name above the Clerk component, on the app background. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-4 py-8">
      <Link
        href="/"
        className="rounded-md text-2xl font-semibold tracking-tight text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Portfolio
      </Link>
      <div className="flex w-full max-w-full justify-center overflow-x-auto">{children}</div>
    </main>
  );
}
