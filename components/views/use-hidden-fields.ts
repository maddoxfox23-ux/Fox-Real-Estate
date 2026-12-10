import { useState } from "react";
import type { FormLayout } from "@/lib/validations/view-types";

/**
 * `show(name, error)` is false for standard fields the form layout hides. The input is only left off the
 * screen: react-hook-form keeps its default value, so saving never blanks it. A hidden field that has a
 * problem is shown (and stays shown), so a save can never fail without saying why.
 */
export function useHiddenFields(layout: FormLayout | null | undefined) {
  const [revealed] = useState(() => new Set<string>());
  return (name: string, error?: unknown): boolean => {
    if (error) revealed.add(name);
    return revealed.has(name) || !layout?.hidden.includes(name);
  };
}
