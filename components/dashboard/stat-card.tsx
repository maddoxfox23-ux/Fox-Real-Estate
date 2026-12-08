import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type Tone = "neutral" | "success" | "danger" | "warning";

// Text colors are the semantic palette darkened slightly so they stay AA on white.
// Meaning is always also carried by a text label next to the figure.
export const TONE_TEXT: Record<Tone, string> = {
  neutral: "",
  success: "text-[color-mix(in_oklab,var(--success)_85%,black)]",
  danger: "text-[color-mix(in_oklab,var(--destructive)_80%,black)]",
  warning: "text-[color-mix(in_oklab,var(--warning)_80%,black)]",
};

export const TONE_BADGE: Record<Tone, string> = {
  neutral: "",
  success: "bg-success/10 " + TONE_TEXT.success,
  danger: "bg-destructive/10 " + TONE_TEXT.danger,
  warning: "bg-warning/10 " + TONE_TEXT.warning,
};

export const STAT_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";

type StatCardProps = {
  label: ReactNode;
  value?: ReactNode;
  helper?: ReactNode;
  tone?: Tone;
  className?: string;
  /** Custom body (lists) shown instead of value/helper. */
  children?: ReactNode;
};

export function StatCard({ label, value, helper, tone = "neutral", className, children }: StatCardProps) {
  return (
    <Card size="sm" className={cn("h-full gap-1 px-4", className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      {children ?? (
        <>
          <p
            className={cn(
              "text-2xl font-semibold tracking-tight tabular-nums break-words",
              TONE_TEXT[tone],
            )}
          >
            {value}
          </p>
          {helper ? <p className="text-xs text-muted-foreground">{helper}</p> : null}
        </>
      )}
    </Card>
  );
}

export function DashboardSection({
  label,
  heading,
  gridClassName = STAT_GRID,
  children,
}: {
  label: string;
  heading: string;
  gridClassName?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} className="grid gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{heading}</h2>
      <div className={gridClassName}>{children}</div>
    </section>
  );
}
