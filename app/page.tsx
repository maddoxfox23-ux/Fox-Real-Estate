import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { buttonVariants } from "@/components/ui/button";

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Your real estate portfolio, in one place</h1>
      <p className="max-w-md text-muted-foreground">
        Track properties, values, and team access across your whole portfolio.
      </p>
      <div className="flex gap-3">
        <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
        <Link href="/sign-up" className={buttonVariants({ size: "lg", variant: "outline" })}>
          Sign up
        </Link>
      </div>
    </main>
  );
}
