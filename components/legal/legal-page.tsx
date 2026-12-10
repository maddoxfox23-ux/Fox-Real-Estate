import type { ReactNode } from "react";
import { BUSINESS } from "@/components/legal/business-details";

/** Shared frame for the legal pages: title, draft notice, effective date and basic text styling. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      <p role="note" className="rounded-lg border-2 border-dashed bg-card px-4 py-3 text-sm font-medium">
        Draft - not yet reviewed by a lawyer
      </p>
      <p className="text-sm text-muted-foreground">Effective date: {BUSINESS.effectiveDate}</p>
      <div className="text-sm leading-relaxed break-words [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </article>
  );
}
