"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { CustomFieldDialog, FIELD_TYPE_LABELS } from "@/components/admin/custom-field-dialog";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import {
  EmptyState,
  TABLE,
  TD,
  TD_ACTIONS,
  TH,
  THEAD,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { FormErrorBanner } from "@/components/layout/form-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  CustomEntity,
  CustomFieldDef,
  CustomFieldInput,
} from "@/lib/validations/custom-fields-types";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  entity: CustomEntity;
  /** Singular, for sentences: "property", "lease". */
  recordName: string;
  /** Including archived ones, in display order. */
  defs: CustomFieldDef[];
  canUpdate: boolean;
  /** The plan lacks custom fields: archiving is the only change allowed. */
  planLocked: boolean;
  createAction: (input: CustomFieldInput) => Promise<ActionResult<unknown>>;
  updateAction: (
    id: string,
    input: Omit<CustomFieldInput, "entity" | "key">,
  ) => Promise<ActionResult<unknown>>;
  archiveAction: (id: string) => Promise<ActionResult<unknown>>;
  restoreAction: (id: string) => Promise<ActionResult<unknown>>;
  reorderAction: (entity: CustomEntity, orderedIds: string[]) => Promise<ActionResult<unknown>>;
};

export function CustomFieldsManager(props: Props) {
  const { entity, recordName, defs, canUpdate, planLocked } = props;
  const createAction = useReverifiedAction(props.createAction);
  const updateAction = useReverifiedAction(props.updateAction);
  const archiveAction = useReverifiedAction(props.archiveAction);
  const restoreAction = useReverifiedAction(props.restoreAction);
  const reorderAction = useReverifiedAction(props.reorderAction);
  const router = useRouter();

  // null = closed, "new" = creating, otherwise editing that field.
  const [editing, setEditing] = useState<CustomFieldDef | "new" | null>(null);
  const [confirming, setConfirming] = useState<CustomFieldDef | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const active = defs.filter((d) => !d.archived);
  const rows = [...active, ...defs.filter((d) => d.archived)];

  const run = async (call: () => Promise<ActionResult<unknown>>, success: string) => {
    setError(null);
    setBusy(true);
    try {
      const result = await call();
      if (!result.ok) {
        setError(adminErrorMessage(result.error));
        return;
      }
      toast.success(success);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, step: -1 | 1) => {
    const ids = active.map((d) => d.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    void run(() => reorderAction(entity, ids), "Order saved");
  };

  const confirmToggle = async () => {
    const def = confirming;
    if (!def) return;
    setConfirming(null);
    await run(
      () => (def.archived ? restoreAction(def.id) : archiveAction(def.id)),
      def.archived ? "Field restored" : "Field archived",
    );
  };

  return (
    <div className="grid gap-4">
      {planLocked ? null : (
        <div>
          <Button type="button" onClick={() => setEditing("new")} disabled={!canUpdate}>
            Add field
          </Button>
        </div>
      )}

      {error ? <FormErrorBanner message={error} /> : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No custom fields yet"
          description={`Your ${recordName} forms show only the standard boxes.`}
        />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[860px]`}>
            <caption className="sr-only">Custom fields for each {recordName}</caption>
            <thead className={THEAD}>
              <tr>
                {["Label", "Key", "Type", "Required", "Visible", "Read-only", "Order", "Status"].map(
                  (heading) => (
                    <th key={heading} scope="col" className={TH}>
                      {heading}
                    </th>
                  ),
                )}
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((def, index) => (
                <tr key={def.id} className={TR}>
                  <th scope="row" className={`${TD} text-left font-medium`}>
                    {def.label}
                  </th>
                  <td className={`${TD} font-mono text-xs text-muted-foreground`}>{def.key}</td>
                  <td className={TD}>{FIELD_TYPE_LABELS[def.fieldType]}</td>
                  <td className={TD}>{def.required ? "Yes" : "No"}</td>
                  <td className={TD}>{def.visible ? "Yes" : "No"}</td>
                  <td className={TD}>{def.readOnly ? "Yes" : "No"}</td>
                  <td className={TD}>
                    {def.archived || planLocked ? (
                      "—"
                    ) : (
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={`Move ${def.label} up`}
                          disabled={!canUpdate || busy || index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={`Move ${def.label} down`}
                          disabled={!canUpdate || busy || index === active.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </td>
                  <td className={TD}>
                    <Badge variant={def.archived ? "outline" : "secondary"}>
                      {def.archived ? "Archived" : "Active"}
                    </Badge>
                  </td>
                  <td className={TD_ACTIONS}>
                    <div className="flex justify-end gap-2">
                      {!def.archived && !planLocked ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Edit ${def.label}`}
                          disabled={!canUpdate || busy}
                          onClick={() => setEditing(def)}
                        >
                          Edit
                        </Button>
                      ) : null}
                      {def.archived && planLocked ? null : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`${def.archived ? "Restore" : "Archive"} ${def.label}`}
                          disabled={!canUpdate || busy}
                          onClick={() => setConfirming(def)}
                        >
                          {def.archived ? "Restore" : "Archive"}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      {editing ? (
        <CustomFieldDialog
          entity={entity}
          field={editing === "new" ? undefined : editing}
          takenKeys={defs.map((d) => d.key)}
          createAction={createAction}
          updateAction={updateAction}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirming?.archived ? "Restore" : "Archive"} {confirming?.label}?
            </DialogTitle>
            <DialogDescription>
              {confirming?.archived
                ? "The field will appear on forms again, with any values saved before."
                : `The field will disappear from forms and pages. Values already saved are kept, and ${
                    planLocked ? "restoring it needs the Portfolio plan." : "you can restore it later."
                  }`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void confirmToggle()}>
              {confirming?.archived ? "Restore field" : "Archive field"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
