"use client";

import { useState } from "react";
import type { CustomFieldSetup } from "@/components/custom-fields/load-custom-fields";
import { FormSection } from "@/components/layout/form-kit";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CUSTOM_LONG_TEXT_MAX,
  CUSTOM_MONEY_MAX_CENTS,
  CUSTOM_TEXT_MAX,
  type CustomFieldDef,
  type CustomValue,
  type CustomValues,
} from "@/lib/validations/custom-fields-types";
import { dollarsToCents, isValidIsoDate } from "@/lib/validations/money";

// Option values only use a-z, 0-9 and "_", so this can never collide with one.
const NOT_SET = "-not-set-";

type Drafts = Record<string, string>;

/** Stored value -> what the input shows. */
function toDraft(def: CustomFieldDef, value: CustomValue | undefined): string {
  if (value === undefined || value === null) return "";
  if (def.fieldType === "money_cents" && typeof value === "number") return (value / 100).toFixed(2);
  return String(value);
}

/** What the input shows -> stored value (null = empty). */
function parseDraft(
  def: CustomFieldDef,
  draft: string,
): { ok: true; value: CustomValue } | { ok: false; message: string } {
  const text = draft.trim();
  if (text === "") return { ok: true, value: null };
  switch (def.fieldType) {
    case "number": {
      const n = Number(text);
      return Number.isFinite(n)
        ? { ok: true, value: n }
        : { ok: false, message: "Enter a valid number" };
    }
    case "money_cents": {
      const money = dollarsToCents(text);
      if (!money.ok) return { ok: false, message: money.message };
      if (money.cents > CUSTOM_MONEY_MAX_CENTS) {
        return { ok: false, message: "Amount must be $10,000,000 or less" };
      }
      return { ok: true, value: money.cents };
    }
    case "date":
      return isValidIsoDate(text)
        ? { ok: true, value: text }
        : { ok: false, message: "Enter a valid date" };
    case "boolean":
      return { ok: true, value: text === "true" };
    default:
      return { ok: true, value: text };
  }
}

/**
 * Custom-field state kept beside a form's own react-hook-form state.
 * With no custom fields it renders nothing and adds nothing to what is saved.
 */
export function useCustomFields(
  setup: CustomFieldSetup | undefined,
  stored: CustomValues | undefined,
  isEdit: boolean,
) {
  const layout = setup?.layout;
  // A field hidden by the form layout is not drawn, checked or sent, so its stored value stays.
  const shown = (setup?.defs ?? []).filter(
    (d) => d.visible && !d.archived && (d.required || !layout?.hidden.includes(`custom.${d.key}`)),
  );
  const canEdit = (def: CustomFieldDef) => !def.readOnly || setup?.canEditReadOnly === true;

  const [initial] = useState<Drafts>(() =>
    Object.fromEntries(shown.map((d) => [d.key, toDraft(d, stored?.[d.key])])),
  );
  const [drafts, setDrafts] = useState<Drafts>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const setDraft = (key: string, value: string) => {
    setDrafts((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  /** Checks the inputs before saving. Returns false (and shows messages) if any is wrong. */
  const validate = (): boolean => {
    const next: Record<string, string> = {};
    for (const def of shown) {
      if (!canEdit(def)) continue;
      const parsed = parseDraft(def, drafts[def.key] ?? "");
      if (!parsed.ok) {
        next[def.key] = parsed.message;
        continue;
      }
      // Older records that never had a value can still be saved.
      const hadValue = (initial[def.key] ?? "") !== "";
      if (def.required && parsed.value === null && (!isEdit || hadValue)) {
        next[def.key] = `${def.label} is required`;
      }
    }
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) document.getElementById(`cf-${first}`)?.focus();
    return !first;
  };

  /**
   * Spread into the action input. Only changed fields are sent (null = cleared); the server
   * keeps every other stored value, including hidden, archived and locked ones.
   */
  const payload = (): { customValues?: CustomValues } => {
    const values: CustomValues = {};
    for (const def of shown) {
      const draft = drafts[def.key] ?? "";
      if (!canEdit(def) || draft === (initial[def.key] ?? "")) continue;
      const parsed = parseDraft(def, draft);
      if (parsed.ok) values[def.key] = parsed.value;
    }
    return Object.keys(values).length > 0 ? { customValues: values } : {};
  };

  /** Puts `customValues.<key>` server errors under their inputs. True if any was placed. */
  const applyServerErrors = (fieldErrors: Record<string, string[]> | undefined): boolean => {
    const next: Record<string, string> = {};
    for (const def of shown) {
      const message = fieldErrors?.[`customValues.${def.key}`]?.[0];
      if (message) next[def.key] = message;
    }
    setErrors(next);
    return Object.keys(next).length > 0;
  };

  // Layout sections first (empty ones skipped), then everything not placed in one.
  const placed = new Set<string>();
  const groups = (layout?.sections ?? []).map((section) => ({
    title: section.title || "Additional details",
    defs: section.fields.flatMap((key) => {
      const def = shown.find((d) => `custom.${d.key}` === key);
      if (!def) return [];
      placed.add(def.key);
      return [def];
    }),
  }));
  groups.push({ title: "Additional details", defs: shown.filter((d) => !placed.has(d.key)) });
  const sections = groups.filter((g) => g.defs.length > 0);

  return { sections, shown, drafts, errors, canEdit, setDraft, validate, payload, applyServerErrors };
}

export function CustomFieldsSection({ fields }: { fields: ReturnType<typeof useCustomFields> }) {
  const { sections, drafts, errors, canEdit, setDraft } = fields;

  return sections.map((section, index) => (
    <FormSection key={index} legend={section.title}>
      {section.defs.map((def) => {
        const id = `cf-${def.key}`;
        const value = drafts[def.key] ?? "";
        const error = errors[def.key] || undefined;
        const disabled = !canEdit(def);
        const helper = [def.helpText, disabled ? "Only an account admin can change this." : null]
          .filter(Boolean)
          .join(" ");
        const describedBy = [helper ? `${id}-hint` : null, error ? `${id}-error` : null]
          .filter(Boolean)
          .join(" ");
        const common = {
          id,
          disabled,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy || undefined,
          "aria-required": def.required && !disabled ? true : undefined,
        };

        const items =
          def.fieldType === "boolean"
            ? [
                { value: NOT_SET, label: "Not set" },
                { value: "true", label: "Yes" },
                { value: "false", label: "No" },
              ]
            : def.fieldType === "choice"
              ? [
                  { value: NOT_SET, label: "Not set" },
                  // An archived option stays selectable only on records that already use it.
                  ...def.options
                    .filter((o) => !o.archived || o.value === value)
                    .map((o) => ({
                      value: o.value,
                      label: o.archived ? `${o.label} (archived)` : o.label,
                    })),
                ]
              : null;

        return (
          <FormField
            key={def.id}
            id={id}
            label={def.label}
            required={def.required && !disabled}
            helper={helper || undefined}
            error={error}
          >
            {items ? (
              <Select
                items={items}
                value={value || NOT_SET}
                onValueChange={(next) => setDraft(def.key, !next || next === NOT_SET ? "" : next)}
                disabled={disabled}
              >
                <SelectTrigger {...common} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : def.fieldType === "long_text" ? (
              <Textarea
                {...common}
                value={value}
                rows={4}
                maxLength={CUSTOM_LONG_TEXT_MAX}
                onChange={(e) => setDraft(def.key, e.target.value)}
              />
            ) : (
              <Input
                {...common}
                value={value}
                type={def.fieldType === "date" ? "date" : "text"}
                inputMode={
                  def.fieldType === "number" || def.fieldType === "money_cents"
                    ? "decimal"
                    : undefined
                }
                maxLength={def.fieldType === "text" ? CUSTOM_TEXT_MAX : undefined}
                placeholder={def.fieldType === "money_cents" ? "0.00 (USD)" : undefined}
                autoComplete="off"
                onChange={(e) => setDraft(def.key, e.target.value)}
              />
            )}
          </FormField>
        );
      })}
    </FormSection>
  ));
}
