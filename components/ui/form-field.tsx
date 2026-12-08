import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";

/**
 * Label above the control, optional muted helper text, and an inline error.
 * The error has id `${id}-error` and the helper `${id}-hint`; controls point at them with aria-describedby.
 */
export function FormField({
  id,
  label,
  error,
  helper,
  required,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  helper?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <div className="grid gap-1.5">
        <Label htmlFor={id}>
          {label}
          {required ? (
            <>
              <span aria-hidden="true" className={TONE_TEXT.danger}>
                *
              </span>
              <span className="sr-only">(required)</span>
            </>
          ) : null}
        </Label>
        {children}
        {helper ? (
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            {helper}
          </p>
        ) : null}
        {error ? (
          <p id={`${id}-error`} role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
