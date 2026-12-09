import type { ReactNode } from "react";
import Link from "next/link";
import { History } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

type Props = {
  id: string;
  title: string;
  description: string;
  /** Audit-log entity (table name) for the "See changes" link. */
  auditEntity: string;
  children: ReactNode;
};

export function SettingsSection({ id, title, description, auditEntity, children }: Props) {
  return (
    <section aria-labelledby={`${id}-heading`} className="grid gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id={`${id}-heading`} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
        <Link
          href={`/admin/audit?entity=${encodeURIComponent(auditEntity)}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <History className="size-4" aria-hidden="true" />
          See changes
        </Link>
      </div>
      {children}
    </section>
  );
}
