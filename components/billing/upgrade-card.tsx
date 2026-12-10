import Link from "next/link";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Shown in place of a feature the current plan does not include. */
export function UpgradeCard({ title, message }: { title: string; message: string }) {
  return (
    <section className="grid justify-items-start gap-3 rounded-xl border border-primary/30 bg-linear-to-br from-primary/10 via-card to-card p-6 shadow-sm">
      <Sparkles className="size-6 text-primary" aria-hidden="true" />
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">{message}</p>
      <Link href="/billing" className={buttonVariants()}>
        See plans
      </Link>
    </section>
  );
}
