import { AlertTriangle, CheckCircle2, CircleDashed, XCircle, type LucideIcon } from "lucide-react";
import { TONE_BADGE } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";

export type PillTone = "ok" | "warning" | "danger" | "neutral";

const PILL: Record<PillTone, { icon: LucideIcon; className: string }> = {
  ok: { icon: CheckCircle2, className: TONE_BADGE.success },
  warning: { icon: AlertTriangle, className: TONE_BADGE.warning },
  danger: { icon: XCircle, className: TONE_BADGE.danger },
  neutral: { icon: CircleDashed, className: "text-muted-foreground" },
};

/** Status shown as an icon plus words, so colour is never the only signal. */
export function StatusPill({ tone, label }: { tone: PillTone; label: string }) {
  const { icon: Icon, className } = PILL[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
