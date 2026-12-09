import type { ReactNode } from "react";
import { StatusPill, type PillTone } from "@/components/admin/status-pill";
import { Card } from "@/components/ui/card";

type Props = {
  title: string;
  tone: PillTone;
  statusLabel: string;
  children: ReactNode;
  /** What this means, in plain words. */
  meaning: string;
  /** What to do when it is not OK. */
  ifProblem: string;
  className?: string;
};

export function HealthCard({ title, tone, statusLabel, children, meaning, ifProblem, className }: Props) {
  return (
    <Card className={`h-full gap-3 px-4 sm:px-5 ${className ?? ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <StatusPill tone={tone} label={statusLabel} />
      </div>
      <div className="grid gap-1 text-sm">{children}</div>
      <div className="grid gap-1 border-t pt-3 text-xs text-muted-foreground">
        <p>{meaning}</p>
        <p>
          <span className="font-medium text-foreground">If it isn&apos;t OK: </span>
          {ifProblem}
        </p>
      </div>
    </Card>
  );
}
