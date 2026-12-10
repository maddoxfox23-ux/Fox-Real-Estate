"use client";

import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Info, Lock } from "lucide-react";
import { toast } from "sonner";
import {
  ENTITY_META,
  ENTITY_ORDER,
  PERMISSION_COLUMNS,
  ReadOnlyNotice,
  adminErrorMessage,
  type PermissionKey,
} from "@/components/admin/admin-shared";
import { FormErrorBanner, FormSection } from "@/components/layout/form-kit";
import { TABLE, TD, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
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
import { Textarea } from "@/components/ui/textarea";
import type { RoleDetail, RolePermission } from "@/lib/validations/admin-types";
import type { ActionResult } from "@/lib/validations/result";

type Perm = Record<PermissionKey, boolean>;
type PermState = Record<string, Perm>;

type Props = {
  role: RoleDetail;
  /** True when the signed-in admin may look but not change (no admin "update" permission). */
  readOnly: boolean;
  /** A custom role on a plan without custom roles: no edits, delete only. */
  planLocked: boolean;
  updateAction: (
    id: string,
    input: { name: string; description: string },
  ) => Promise<ActionResult<unknown>>;
  permissionsAction: (
    roleId: string,
    permissions: RolePermission[],
  ) => Promise<ActionResult<unknown>>;
  deleteAction: (id: string) => Promise<ActionResult<unknown>>;
};

const EMPTY_PERM: Perm = { canCreate: false, canRead: false, canUpdate: false, canDelete: false };

function toState(permissions: RolePermission[]): PermState {
  const state: PermState = {};
  for (const entity of ENTITY_ORDER) {
    const found = permissions.find((p) => p.entity === entity);
    state[entity] = found
      ? {
          canCreate: found.canCreate,
          canRead: found.canRead,
          canUpdate: found.canUpdate,
          canDelete: found.canDelete,
        }
      : { ...EMPTY_PERM };
  }
  return state;
}

function toPermissions(state: PermState): RolePermission[] {
  return ENTITY_ORDER.map((entity) => ({ entity, ...(state[entity] ?? EMPTY_PERM) }));
}

function sameState(a: PermState, b: PermState): boolean {
  return ENTITY_ORDER.every((entity) =>
    PERMISSION_COLUMNS.every((col) => a[entity]?.[col.key] === b[entity]?.[col.key]),
  );
}

type CheckProps = {
  checked: boolean;
  indeterminate?: boolean;
  disabled: boolean;
  label: string;
  row: number;
  col: number;
  onChange: (next: boolean) => void;
};

function Check({ checked, indeterminate = false, disabled, label, row, col, onChange }: CheckProps) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      aria-checked={indeterminate ? "mixed" : checked}
      data-r={row}
      data-c={col}
      onChange={(e) => onChange(e.target.checked)}
      className="size-4 cursor-pointer accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
    />
  );
}

function PermissionMatrix({
  state,
  onChange,
  disabled,
}: {
  state: PermState;
  onChange: (next: PermState) => void;
  disabled: boolean;
}) {
  const setCell = (entity: string, key: PermissionKey, value: boolean) =>
    onChange({ ...state, [entity]: { ...state[entity], [key]: value } });

  const setRow = (entity: string, value: boolean) =>
    onChange({
      ...state,
      [entity]: { canCreate: value, canRead: value, canUpdate: value, canDelete: value },
    });

  const setColumn = (key: PermissionKey, value: boolean) => {
    const next: PermState = {};
    for (const entity of ENTITY_ORDER) next[entity] = { ...state[entity], [key]: value };
    onChange(next);
  };

  const rowCount = (entity: string) =>
    PERMISSION_COLUMNS.filter((col) => state[entity]?.[col.key]).length;
  const colCount = (key: PermissionKey) =>
    ENTITY_ORDER.filter((entity) => state[entity]?.[key]).length;

  // Arrow keys move between boxes like a spreadsheet; Space toggles (native).
  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
    const row = Number(target.dataset.r);
    const col = Number(target.dataset.c);
    let dr = 0;
    let dc = 0;
    if (event.key === "ArrowUp") dr = -1;
    else if (event.key === "ArrowDown") dr = 1;
    else if (event.key === "ArrowLeft") dc = -1;
    else if (event.key === "ArrowRight") dc = 1;
    else return;
    event.preventDefault();
    event.currentTarget
      .querySelector<HTMLInputElement>(`input[data-r="${row + dr}"][data-c="${col + dc}"]`)
      ?.focus();
  };

  return (
    <TableWrap>
      <table className={`${TABLE} min-w-[620px]`} onKeyDown={onKeyDown}>
        <caption className="sr-only">
          Permissions for this role. Each row is an area of the app. Each column is something a
          member can do there. Use the arrow keys to move and the space bar to tick a box.
        </caption>
        <thead className={THEAD}>
          <tr>
            <th scope="col" className={TH}>Area</th>
            <th scope="col" className={`${TH} text-center`}>All</th>
            {PERMISSION_COLUMNS.map((col, i) => {
              const count = colCount(col.key);
              return (
                <th key={col.key} scope="col" className={`${TH} text-center`}>
                  <div className="grid justify-items-center gap-1.5">
                    <span>{col.label}</span>
                    <Check
                      checked={count === ENTITY_ORDER.length}
                      indeterminate={count > 0 && count < ENTITY_ORDER.length}
                      disabled={disabled}
                      label={`Select all ${col.label} permissions`}
                      row={0}
                      col={i + 1}
                      onChange={(value) => setColumn(col.key, value)}
                    />
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {ENTITY_ORDER.map((entity, r) => {
            const meta = ENTITY_META[entity];
            const count = rowCount(entity);
            return (
              <tr key={entity} className={TR}>
                <th scope="row" className={`${TD} text-left font-normal`}>
                  <p className="font-medium">{meta.label}</p>
                  <p className="text-xs text-muted-foreground">{meta.description}</p>
                </th>
                <td className={`${TD} text-center`}>
                  <Check
                    checked={count === PERMISSION_COLUMNS.length}
                    indeterminate={count > 0 && count < PERMISSION_COLUMNS.length}
                    disabled={disabled}
                    label={`Select all permissions for ${meta.label}`}
                    row={r + 1}
                    col={0}
                    onChange={(value) => setRow(entity, value)}
                  />
                </td>
                {PERMISSION_COLUMNS.map((col, i) => (
                  <td key={col.key} className={`${TD} text-center`}>
                    <Check
                      checked={state[entity]?.[col.key] ?? false}
                      disabled={disabled}
                      label={`${meta.label}: ${col.label}`}
                      row={r + 1}
                      col={i + 1}
                      onChange={(value) => setCell(entity, col.key, value)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableWrap>
  );
}

export function RoleEditor({
  role,
  readOnly,
  planLocked,
  updateAction: rawUpdateAction,
  permissionsAction: rawPermissionsAction,
  deleteAction: rawDeleteAction,
}: Props) {
  const updateAction = useReverifiedAction(rawUpdateAction);
  const permissionsAction = useReverifiedAction(rawPermissionsAction);
  const deleteAction = useReverifiedAction(rawDeleteAction);
  const router = useRouter();
  const isOwnerRole = role.isSystem && role.name.trim().toLowerCase() === "owner";
  const locked = readOnly || isOwnerRole;
  const editLocked = locked || planLocked;
  const nameLocked = editLocked || role.isSystem;

  const [saved, setSaved] = useState(() => ({
    name: role.name,
    description: role.description ?? "",
    perms: toState(role.permissions),
  }));
  const [name, setName] = useState(saved.name);
  const [description, setDescription] = useState(saved.description);
  const [perms, setPerms] = useState<PermState>(saved.perms);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const metaDirty = name !== saved.name || description !== saved.description;
  const permsDirty = !sameState(perms, saved.perms);
  const dirty = metaDirty || permsDirty;

  // Warn before closing the tab with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const save = async () => {
    setFormError(null);
    setFieldErrors({});
    if (metaDirty && name.trim() === "") {
      setFieldErrors({ name: ["Enter a name for the role."] });
      return;
    }
    setSaving(true);
    try {
      let next = saved;
      if (metaDirty) {
        const result = await updateAction(role.id, {
          name: name.trim(),
          description: description.trim(),
        });
        if (!result.ok) {
          setFieldErrors(result.fieldErrors ?? {});
          setFormError(adminErrorMessage(result.error));
          return;
        }
        next = { ...next, name: name.trim(), description: description.trim() };
        setSaved(next);
        setName(next.name);
        setDescription(next.description);
      }
      if (permsDirty) {
        const result = await permissionsAction(role.id, toPermissions(perms));
        if (!result.ok) {
          setFormError(adminErrorMessage(result.error));
          return;
        }
        next = { ...next, perms };
        setSaved(next);
      }
      toast.success("Role saved");
      router.refresh();
    } catch {
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const discard = () => {
    setName(saved.name);
    setDescription(saved.description);
    setPerms(saved.perms);
    setFormError(null);
    setFieldErrors({});
  };

  const remove = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      const result = await deleteAction(role.id);
      if (!result.ok) {
        setDeleteError(adminErrorMessage(result.error));
        return;
      }
      toast.success("Role deleted");
      setConfirmOpen(false);
      router.push("/admin/roles");
      router.refresh();
    } catch {
      setDeleteError("Something went wrong. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const canDelete = !role.isSystem && !locked && role.memberCount === 0;

  return (
    <div className="grid gap-6">
      {readOnly ? <ReadOnlyNotice /> : null}
      {isOwnerRole ? (
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
        >
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-medium text-foreground">The Owner role can&apos;t be changed.</span>{" "}
            It always has full access, so the account can never be locked out.
          </span>
        </p>
      ) : role.isSystem ? (
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
        >
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            This is a built-in role. You can change what it is allowed to do, but not its name, and
            it can&apos;t be deleted.
          </span>
        </p>
      ) : null}

      {formError ? <FormErrorBanner message={formError} /> : null}

      <FormSection legend="Details" className="max-w-2xl">
        <FormField id="role-name" label="Name" required error={fieldErrors.name?.[0]}>
          <Input
            id="role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={nameLocked}
            autoComplete="off"
            aria-invalid={fieldErrors.name ? true : undefined}
            aria-describedby={fieldErrors.name ? "role-name-error" : undefined}
          />
        </FormField>
        <FormField id="role-description" label="Description (optional)" error={fieldErrors.description?.[0]}>
          <Textarea
            id="role-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={editLocked}
          />
        </FormField>
      </FormSection>

      <section aria-label="Permissions" className="grid gap-3">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold tracking-tight">Permissions</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Tick what members with this role can do in each area. &quot;Read&quot; means view,
            &quot;Create&quot; means add new, &quot;Update&quot; means edit, and &quot;Delete&quot;
            means remove. Use the box in a column heading, or &quot;All&quot; at the start of a row,
            to tick everything in it.
          </p>
        </div>
        <PermissionMatrix state={perms} onChange={setPerms} disabled={editLocked || saving} />
      </section>

      {editLocked ? null : (
        <div className="flex flex-wrap items-center gap-3 border-t pt-5">
          <Button type="button" onClick={save} disabled={!dirty || saving}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
          <Button type="button" variant="outline" onClick={discard} disabled={!dirty || saving}>
            Discard changes
          </Button>
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {dirty ? (
              <span className="inline-flex items-center gap-2 font-medium text-foreground">
                <span aria-hidden="true" className="size-2 rounded-full bg-warning" />
                Unsaved changes
              </span>
            ) : (
              "All changes saved"
            )}
          </p>
        </div>
      )}

      {role.isSystem ? null : (
        <section
          aria-label="Delete role"
          className="grid max-w-2xl gap-3 rounded-xl border border-destructive/30 bg-card p-4 shadow-sm sm:p-5"
        >
          <div className="grid gap-1">
            <h2 className="text-base font-semibold tracking-tight">Delete role</h2>
            <p className="text-sm text-muted-foreground">
              {role.memberCount > 0
                ? `${role.memberCount} ${role.memberCount === 1 ? "member uses" : "members use"} this role. Give them a different role on the Members page before deleting it.`
                : "Removes this role for good. You will be asked to confirm."}
            </p>
          </div>
          <div>
            <Button
              type="button"
              variant="destructive"
              disabled={!canDelete}
              onClick={() => setConfirmOpen(true)}
            >
              Delete role
            </Button>
          </div>
        </section>
      )}

      <Dialog
        open={confirmOpen}
        onOpenChange={(next) => {
          setConfirmOpen(next);
          if (!next) setDeleteError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &quot;{role.name}&quot;?</DialogTitle>
            <DialogDescription>
              This can&apos;t be undone. No members currently use this role.
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <FormErrorBanner message={deleteError} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
