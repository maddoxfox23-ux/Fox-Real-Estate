"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { FormErrorBanner } from "@/components/layout/form-kit";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  CustomEntity,
  CustomFieldDef,
  CustomFieldInput,
  CustomFieldOption,
  CustomFieldType,
} from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";

export const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Short text",
  long_text: "Long text",
  number: "Number",
  date: "Date",
  boolean: "Yes / no",
  choice: "Choice from a list",
  money_cents: "Money (USD)",
};

const TYPE_ITEMS = (Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((value) => ({
  value,
  label: FIELD_TYPE_LABELS[value],
}));

const FLAGS = [
  { key: "required", label: "Required", hint: "Must be filled in on new records." },
  { key: "visible", label: "Visible", hint: "Shown on forms and pages." },
  { key: "readOnly", label: "Read-only", hint: "Only an account admin can change the value." },
] as const;

type OptionRow = CustomFieldOption & { isNew: boolean };

function slug(label: string, max: number): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, max);
}

function unique(base: string, taken: string[]): string {
  let candidate = base;
  for (let n = 2; taken.includes(candidate); n += 1) candidate = `${base}_${n}`;
  return candidate;
}

/** Keys must start with a letter and be 2-41 characters. */
function suggestKey(label: string, taken: string[]): string {
  let key = slug(label, 36);
  if (key === "") return "";
  if (!/^[a-z]/.test(key)) key = `f_${key}`.slice(0, 36);
  if (key.length < 2) key = `${key}_field`;
  return unique(key, taken);
}

type Props = {
  entity: CustomEntity;
  /** Present when editing. */
  field?: CustomFieldDef;
  /** Keys already used for this record type, archived ones included (never reused). */
  takenKeys: string[];
  createAction: (input: CustomFieldInput) => Promise<ActionResult<unknown>>;
  updateAction: (
    id: string,
    input: Omit<CustomFieldInput, "entity" | "key">,
  ) => Promise<ActionResult<unknown>>;
  onClose: () => void;
};

export function CustomFieldDialog({
  entity,
  field,
  takenKeys,
  createAction,
  updateAction,
  onClose,
}: Props) {
  const router = useRouter();
  const [label, setLabel] = useState(field?.label ?? "");
  const [typedKey, setTypedKey] = useState<string | null>(null);
  const [fieldType, setFieldType] = useState<CustomFieldType>(field?.fieldType ?? "text");
  const [helpText, setHelpText] = useState(field?.helpText ?? "");
  const [flags, setFlags] = useState({
    required: field?.required ?? false,
    visible: field?.visible ?? true,
    readOnly: field?.readOnly ?? false,
  });
  const [options, setOptions] = useState<OptionRow[]>(() =>
    (field?.options ?? []).map((o) => ({ ...o, isNew: false })),
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const key = field?.key ?? typedKey ?? suggestKey(label, takenKeys);

  const updateOption = (index: number, patch: Partial<OptionRow>) =>
    setOptions((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  /** Saved options keep their stored value; new ones get one from their label. */
  const buildOptions = (): CustomFieldOption[] => {
    const taken = options.filter((o) => !o.isNew).map((o) => o.value);
    return options
      .filter((o) => !o.isNew || o.label.trim() !== "")
      .map((o) => {
        let value = o.value;
        if (o.isNew) {
          value = unique(slug(o.label, 36) || "option", taken);
          taken.push(value);
        }
        return { value, label: o.label.trim(), archived: o.archived };
      });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const built = fieldType === "choice" ? buildOptions() : null;
    const problems: Record<string, string[]> = {};
    if (label.trim() === "") problems.label = ["Enter a label."];
    if (!field && !/^[a-z][a-z0-9_]{1,40}$/.test(key)) {
      problems.key = ["Use 2 to 41 lowercase letters, numbers or underscores, starting with a letter."];
    }
    if (built && (built.length === 0 || built.length > 50)) {
      problems.options = ["Add between 1 and 50 options."];
    } else if (built?.some((o) => o.label === "")) {
      problems.options = ["Every option needs a name."];
    }
    if (Object.keys(problems).length > 0) {
      setFieldErrors(problems);
      return;
    }

    const input = {
      label: label.trim(),
      fieldType,
      ...flags,
      helpText: helpText.trim(),
      options: built ?? [],
    };

    setSaving(true);
    try {
      const result = field
        ? await updateAction(field.id, input)
        : await createAction({ entity, key, ...input });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(adminErrorMessage(result.error));
        return;
      }
      toast.success(field ? "Field saved" : "Field added");
      onClose();
      router.refresh();
    } catch {
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const describe = (id: string, hasHint: boolean, errorKey: string) => ({
    id,
    "aria-invalid": fieldErrors[errorKey] ? true : undefined,
    "aria-describedby":
      [hasHint ? `${id}-hint` : null, fieldErrors[errorKey] ? `${id}-error` : null]
        .filter(Boolean)
        .join(" ") || undefined,
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{field ? `Edit ${field.label}` : "Add a field"}</DialogTitle>
          <DialogDescription>
            {field
              ? "The key and type are fixed once a field exists."
              : "Choose carefully: the key and type cannot be changed later."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          {formError ? <FormErrorBanner message={formError} /> : null}
          <FormField id="field-label" label="Label" required error={fieldErrors.label?.[0]}>
            <Input
              {...describe("field-label", false, "label")}
              value={label}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setLabel(e.target.value)}
            />
          </FormField>
          <FormField
            id="field-key"
            label="Key"
            required={!field}
            helper="A short internal name, used in exports. Filled in from the label."
            error={fieldErrors.key?.[0]}
          >
            <Input
              {...describe("field-key", true, "key")}
              value={key}
              disabled={Boolean(field)}
              maxLength={41}
              autoComplete="off"
              onChange={(e) => setTypedKey(e.target.value)}
            />
          </FormField>
          <FormField id="field-type" label="Type" error={fieldErrors.fieldType?.[0]}>
            <Select
              items={TYPE_ITEMS}
              value={fieldType}
              disabled={Boolean(field)}
              onValueChange={(value) => {
                const next = TYPE_ITEMS.find((item) => item.value === value);
                if (next) setFieldType(next.value);
              }}
            >
              <SelectTrigger {...describe("field-type", false, "fieldType")} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPE_ITEMS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          {fieldType === "choice" ? (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Options</legend>
              <p className="text-sm text-muted-foreground">
                Saved options can be renamed or archived, not deleted.
              </p>
              {options.map((option, index) => {
                const verb = option.isNew ? "Remove" : option.archived ? "Restore" : "Archive";
                return (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      value={option.label}
                      maxLength={80}
                      aria-label={`Option ${index + 1} name`}
                      onChange={(e) => updateOption(index, { label: e.target.value })}
                    />
                    {option.archived ? (
                      <span className="text-xs text-muted-foreground">Archived</span>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`${verb} option ${index + 1}`}
                      onClick={() =>
                        option.isNew
                          ? setOptions((rows) => rows.filter((_, i) => i !== index))
                          : updateOption(index, { archived: !option.archived })
                      }
                    >
                      {verb}
                    </Button>
                  </div>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={options.length >= 50}
                onClick={() =>
                  setOptions((rows) => [
                    ...rows,
                    { value: "", label: "", archived: false, isNew: true },
                  ])
                }
              >
                Add option
              </Button>
              {fieldErrors.options ? (
                <p role="alert" className="text-sm text-destructive">
                  {fieldErrors.options[0]}
                </p>
              ) : null}
            </fieldset>
          ) : null}

          <FormField
            id="field-help"
            label="Help text (optional)"
            helper="Shown under the box on forms."
            error={fieldErrors.helpText?.[0]}
          >
            <Input
              {...describe("field-help", true, "helpText")}
              value={helpText}
              maxLength={200}
              onChange={(e) => setHelpText(e.target.value)}
            />
          </FormField>

          <div className="grid gap-2">
            {FLAGS.map((flag) => (
              <div key={flag.key} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  id={`field-${flag.key}`}
                  checked={flags[flag.key]}
                  aria-describedby={`field-${flag.key}-hint`}
                  onChange={(e) => setFlags((f) => ({ ...f, [flag.key]: e.target.checked }))}
                  className="mt-0.5 size-4 shrink-0 rounded border-input accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                />
                <div className="grid gap-0.5">
                  <Label htmlFor={`field-${flag.key}`}>{flag.label}</Label>
                  <p id={`field-${flag.key}-hint`} className="text-xs text-muted-foreground">
                    {flag.hint}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : field ? "Save field" : "Add field"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
