"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { CHECKBOX, moved, OrderButtons } from "@/components/admin/order-controls";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { FormErrorBanner, FormSection } from "@/components/layout/form-kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CustomEntity } from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";
import type { FormFieldInfo } from "@/lib/validations/view-catalog";
import { SECTION_TITLE_MAX, type FormLayout } from "@/lib/validations/view-types";

type Saved = ActionResult<{ entity: CustomEntity; roleId: string | null }>;

type Props = {
  entity: CustomEntity;
  roleId: string | null;
  layout: FormLayout | null;
  standardFields: FormFieldInfo[];
  /** Active custom fields; keys are "custom.<key>". */
  customFields: FormFieldInfo[];
  canUpdate: boolean;
  /** The plan lacks form layouts: the saved layout is read-only and can only be reset. */
  planLocked: boolean;
  saveAction: (entity: CustomEntity, roleId: string | null, layout: FormLayout) => Promise<Saved>;
  resetAction: (entity: CustomEntity, roleId: string | null) => Promise<Saved>;
};

function HideRow({
  field,
  hidden,
  disabled,
  onChange,
}: {
  field: FormFieldInfo;
  hidden: boolean;
  disabled: boolean;
  onChange: (hidden: boolean) => void;
}) {
  const id = `hide-${field.key}`;
  return (
    <li className="flex items-center justify-between gap-3 text-sm">
      <span>{field.label}</span>
      {field.required ? (
        <span className="text-muted-foreground">Required, always shown</span>
      ) : (
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id={id}
            className={CHECKBOX}
            checked={hidden}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
          />
          <Label htmlFor={id}>
            Hide<span className="sr-only"> {field.label}</span>
          </Label>
        </div>
      )}
    </li>
  );
}

export function FormLayoutEditor(props: Props) {
  const { entity, roleId, layout, standardFields, customFields, canUpdate, planLocked } = props;
  const saveAction = useReverifiedAction(props.saveAction);
  const resetAction = useReverifiedAction(props.resetAction);
  const router = useRouter();
  const [hidden, setHidden] = useState<string[]>(layout?.hidden ?? []);
  const [sections, setSections] = useState(layout?.sections ?? []);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = !canUpdate || busy || planLocked;
  const resetDisabled = !canUpdate || busy;

  const label = (key: string) => customFields.find((f) => f.key === key)?.label ?? key;
  const unplaced = customFields.filter((f) => !sections.some((s) => s.fields.includes(f.key)));
  const toggle = (key: string, hide: boolean) =>
    setHidden((list) => (hide ? [...list, key] : list.filter((k) => k !== key)));
  const patch = (index: number, change: Partial<FormLayout["sections"][number]>) =>
    setSections((list) => list.map((s, i) => (i === index ? { ...s, ...change } : s)));

  const run = async (call: () => Promise<Saved>, success: string, after?: () => void) => {
    setError(null);
    setBusy(true);
    try {
      const result = await call();
      if (!result.ok) {
        const detail = Object.values(result.fieldErrors ?? {})[0]?.[0];
        setError(detail ?? adminErrorMessage(result.error));
        return;
      }
      after?.();
      toast.success(success);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid max-w-2xl gap-6">
      <p className="text-sm font-medium">
        {layout
          ? "This audience has a saved layout."
          : roleId === null
            ? "No saved layout: the standard form is shown."
            : "No layout for this role: it follows Everyone."}
      </p>

      <FormSection legend="Standard fields">
        <ul className="grid gap-3">
          {standardFields.map((field) => (
            <HideRow
              key={field.key}
              field={field}
              hidden={hidden.includes(field.key)}
              disabled={disabled}
              onChange={(hide) => toggle(field.key, hide)}
            />
          ))}
        </ul>
      </FormSection>

      {customFields.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          This record type has no custom fields, so there is nothing to arrange into sections.
        </p>
      ) : (
        <>
          <FormSection
            legend="Custom field visibility"
            description="Hidden custom fields do not appear on the add and edit forms."
          >
            <ul className="grid gap-3">
              {customFields.map((field) => (
                <HideRow
                  key={field.key}
                  field={field}
                  hidden={hidden.includes(field.key)}
                  disabled={disabled}
                  onChange={(hide) => toggle(field.key, hide)}
                />
              ))}
            </ul>
          </FormSection>

          <FormSection
            legend="Custom field sections"
            description={`Group custom fields under your own headings. Anything not placed in a section appears under "Additional details".`}
          >
            {sections.map((section, index) => {
              const name = section.title || `section ${index + 1}`;
              const items = unplaced.map((f) => ({ value: f.key, label: f.label }));
              return (
                <div key={index} className="grid gap-3 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={section.title}
                      maxLength={SECTION_TITLE_MAX}
                      disabled={disabled}
                      placeholder="Section heading"
                      aria-label={`Heading of section ${index + 1}`}
                      className="min-w-40 flex-1"
                      onChange={(e) => patch(index, { title: e.target.value })}
                    />
                    <OrderButtons
                      name={name}
                      index={index}
                      count={sections.length}
                      disabled={disabled}
                      onMove={(step) => setSections((list) => moved(list, index, step))}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled}
                      aria-label={`Remove ${name}`}
                      onClick={() => setSections((list) => list.filter((_, i) => i !== index))}
                    >
                      Remove
                    </Button>
                  </div>
                  <ul className="grid gap-2">
                    {section.fields.map((key, position) => (
                      <li key={key} className="flex items-center justify-between gap-2 text-sm">
                        <span>{label(key)}</span>
                        <div className="flex gap-2">
                          <OrderButtons
                            name={label(key)}
                            index={position}
                            count={section.fields.length}
                            disabled={disabled}
                            onMove={(step) =>
                              patch(index, { fields: moved(section.fields, position, step) })
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={disabled}
                            aria-label={`Take ${label(key)} out of ${name}`}
                            onClick={() =>
                              patch(index, { fields: section.fields.filter((k) => k !== key) })
                            }
                          >
                            Take out
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {items.length > 0 ? (
                    <Select
                      items={items}
                      value={null}
                      disabled={disabled}
                      onValueChange={(key: string | null) => {
                        if (key) patch(index, { fields: [...section.fields, key] });
                      }}
                    >
                      <SelectTrigger className="w-full" aria-label={`Add a field to ${name}`}>
                        <SelectValue placeholder="Add a field to this section" />
                      </SelectTrigger>
                      <SelectContent>
                        {items.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : null}
                </div>
              );
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={disabled || sections.length >= 20}
              onClick={() => setSections((list) => [...list, { title: "", fields: [] }])}
            >
              Add section
            </Button>
          </FormSection>
        </>
      )}

      {error ? <FormErrorBanner message={error} /> : null}

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        {planLocked ? null : (
          <Button
            type="button"
            disabled={disabled}
            onClick={() =>
              void run(() => saveAction(entity, roleId, { sections, hidden }), "Layout saved")
            }
          >
            {busy ? "Saving..." : "Save layout"}
          </Button>
        )}
        {confirmingReset ? (
          <>
            <span className="text-sm">Remove this saved layout?</span>
            <Button
              type="button"
              variant="destructive"
              disabled={resetDisabled}
              onClick={() => {
                setConfirmingReset(false);
                void run(
                  () => resetAction(entity, roleId),
                  "Layout reset",
                  () => {
                    setHidden([]);
                    setSections([]);
                  },
                );
              }}
            >
              Yes, reset
            </Button>
            <Button type="button" variant="outline" onClick={() => setConfirmingReset(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={resetDisabled || !layout}
            onClick={() => setConfirmingReset(true)}
          >
            Reset to standard
          </Button>
        )}
      </div>
    </div>
  );
}
