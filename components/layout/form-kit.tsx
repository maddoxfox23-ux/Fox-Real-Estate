import type { ReactNode } from "react";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";

/** Single-column form, comfortable field spacing. */
export const FORM_CLASS = "grid max-w-2xl gap-6";

/** Related fields grouped in a card with a visible legend. */
export function FormSection({
  legend,
  description,
  className,
  children,
}: {
  legend: string;
  description?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset
      className={cn("grid min-w-0 gap-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5", className)}
    >
      <legend className="px-1 text-base font-semibold tracking-tight">{legend}</legend>
      {description ? <p className="-mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {children}
    </fieldset>
  );
}

/** Form-level error banner (server errors). */
export function FormErrorBanner({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className={cn("rounded-lg bg-destructive/10 px-3 py-2 text-sm", TONE_TEXT.danger)}
    >
      {message}
    </p>
  );
}

/** Explains the required-field asterisk shown by FormField. */
export function RequiredNote() {
  return (
    <p className="text-sm text-muted-foreground">
      Fields marked <span aria-hidden="true">*</span>
      <span className="sr-only">with an asterisk</span> are required.
    </p>
  );
}

/** Primary Save + secondary Cancel, at the bottom of the form (not sticky). */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 border-t pt-5">{children}</div>;
}
