import type { ReactNode } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shared list/table styling, matching the report tables:
 * rounded bordered wrapper that scrolls horizontally, muted header, zebra + hover rows.
 */
export function TableWrap({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border bg-card shadow-sm", className)}>
      {children}
    </div>
  );
}

export const TABLE = "w-full min-w-[640px] text-sm";
export const THEAD = "bg-muted/50 text-left text-muted-foreground";
export const TR = "border-t even:bg-muted/30 hover:bg-accent/60";
export const TH = "px-4 py-2.5 text-left font-medium whitespace-nowrap";
export const TH_NUM = "px-4 py-2.5 text-right font-medium whitespace-nowrap";
export const TD = "px-4 py-2.5";
export const TD_NUM = "px-4 py-2.5 text-right tabular-nums";
export const TD_ACTIONS = "px-4 py-2.5 text-right";
export const TFOOT = "border-t-2 bg-muted/50 font-semibold";
export const ROW_LINK = "font-medium text-primary underline-offset-4 hover:underline";

/** One sentence plus a primary action. */
export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="grid justify-items-start gap-3 rounded-xl border border-dashed bg-card p-6 shadow-sm">
      <div className="grid gap-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className={buttonVariants()}>
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
