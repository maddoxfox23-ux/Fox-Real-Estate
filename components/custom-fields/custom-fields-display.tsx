import { Card } from "@/components/ui/card";
import { formatCents, formatDate } from "@/lib/format";
import type {
  CustomFieldDef,
  CustomValue,
  CustomValues,
} from "@/lib/validations/custom-fields-types";

export function formatCustomValue(def: CustomFieldDef, value: CustomValue | undefined): string {
  if (value === undefined || value === null || value === "") return "—";
  if (def.fieldType === "money_cents" && typeof value === "number") return formatCents(value);
  if (def.fieldType === "number" && typeof value === "number") {
    return value.toLocaleString("en-US", { maximumFractionDigits: 10 });
  }
  if (def.fieldType === "date" && typeof value === "string") return formatDate(value);
  if (def.fieldType === "boolean") return value === true ? "Yes" : "No";
  if (def.fieldType === "choice") {
    return def.options.find((o) => o.value === value)?.label ?? String(value);
  }
  return String(value);
}

/** Read-only custom values for detail pages. Renders nothing when there are no visible fields. */
export function CustomFieldsDisplay({
  defs,
  values,
}: {
  defs: CustomFieldDef[];
  values: CustomValues | undefined;
}) {
  const shown = defs.filter((d) => d.visible && !d.archived);
  if (shown.length === 0) return null;

  return (
    <section aria-label="Additional details" className="grid gap-3">
      <h2 className="text-lg font-semibold tracking-tight">Additional details</h2>
      <Card className="px-4 sm:px-5">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((def) => (
            <div
              key={def.id}
              className={def.fieldType === "long_text" ? "min-w-0 sm:col-span-2 lg:col-span-4" : "min-w-0"}
            >
              <dt className="text-muted-foreground">{def.label}</dt>
              <dd className="font-medium break-words whitespace-pre-wrap">
                {formatCustomValue(def, values?.[def.key])}
              </dd>
            </div>
          ))}
        </dl>
      </Card>
    </section>
  );
}
