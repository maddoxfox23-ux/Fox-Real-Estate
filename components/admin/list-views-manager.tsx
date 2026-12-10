"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { CHECKBOX, moved, OrderButtons } from "@/components/admin/order-controls";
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
import type { ActionResult } from "@/lib/validations/result";
import type { ListColumn } from "@/lib/validations/view-catalog";
import {
  VIEW_COLUMNS_MAX,
  VIEW_NAME_MAX,
  type ListEntity,
  type SavedView,
  type SavedViewInput,
} from "@/lib/validations/view-types";

type Role = { id: string; name: string };

const EVERYONE = "everyone";
const NO_SORT = "standard";

type Props = {
  entity: ListEntity;
  views: SavedView[];
  /** Standard columns plus visible custom fields. */
  columns: ListColumn[];
  roles: Role[];
  canUpdate: boolean;
  saveAction: (input: SavedViewInput) => Promise<ActionResult<{ id: string }>>;
  deleteAction: (id: string) => Promise<ActionResult<{ id: string }>>;
};

export function ListViewsManager(props: Props) {
  const { entity, views, columns, roles, canUpdate } = props;
  const saveAction = useReverifiedAction(props.saveAction);
  const deleteAction = useReverifiedAction(props.deleteAction);
  const router = useRouter();
  // null = closed, "new" = creating, otherwise editing that view.
  const [editing, setEditing] = useState<SavedView | "new" | null>(null);
  const [deleting, setDeleting] = useState<SavedView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = (key: string) => columns.find((c) => c.key === key)?.label ?? key;
  const audience = (roleId: string | null) =>
    roleId === null ? "Everyone" : (roles.find((r) => r.id === roleId)?.name ?? "A role");

  const confirmDelete = async () => {
    const view = deleting;
    if (!view) return;
    setDeleting(null);
    setError(null);
    setBusy(true);
    try {
      const result = await deleteAction(view.id);
      if (!result.ok) {
        setError(adminErrorMessage(result.error));
        return;
      }
      toast.success("View deleted");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div>
        <Button type="button" onClick={() => setEditing("new")} disabled={!canUpdate}>
          Add view
        </Button>
      </div>

      {error ? <FormErrorBanner message={error} /> : null}

      {views.length === 0 ? (
        <EmptyState title="No saved views yet" description="Everyone sees the standard list." />
      ) : (
        <TableWrap>
          <table className={`${TABLE} min-w-[760px]`}>
            <caption className="sr-only">Saved views</caption>
            <thead className={THEAD}>
              <tr>
                {["Name", "Columns", "Sorted by", "Applies to", "Default"].map((heading) => (
                  <th key={heading} scope="col" className={TH}>
                    {heading}
                  </th>
                ))}
                <th scope="col" className={TH}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {views.map((view) => (
                <tr key={view.id} className={TR}>
                  <th scope="row" className={`${TD} text-left font-medium`}>
                    {view.name}
                  </th>
                  <td className={TD}>{view.columns.map(label).join(", ")}</td>
                  <td className={TD}>
                    {view.sort
                      ? `${label(view.sort.key)} (${view.sort.dir === "asc" ? "ascending" : "descending"})`
                      : "Standard order"}
                  </td>
                  <td className={TD}>{audience(view.roleId)}</td>
                  <td className={TD}>{view.isDefault ? "Yes" : "No"}</td>
                  <td className={TD_ACTIONS}>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Edit ${view.name}`}
                        disabled={!canUpdate || busy}
                        onClick={() => setEditing(view)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${view.name}`}
                        disabled={!canUpdate || busy}
                        onClick={() => setDeleting(view)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      {editing ? (
        <ViewDialog
          entity={entity}
          view={editing === "new" ? undefined : editing}
          columns={columns}
          roles={roles}
          saveAction={saveAction}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleting?.name}?</DialogTitle>
            <DialogDescription>
              The view is removed for everyone who used it. Your records are not affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()}>
              Delete view
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Choice({
  id,
  label,
  value,
  items,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  items: Array<{ value: string; label: string }>;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <FormField id={id} label={label} error={error}>
      <Select
        items={items}
        value={value}
        onValueChange={(next: string | null) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        >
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
    </FormField>
  );
}

function ViewDialog({
  entity,
  view,
  columns,
  roles,
  saveAction,
  onClose,
}: {
  entity: ListEntity;
  view?: SavedView;
  columns: ListColumn[];
  roles: Role[];
  saveAction: (input: SavedViewInput) => Promise<ActionResult<{ id: string }>>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(view?.name ?? "");
  // Ticked columns first, in view order; a new view starts with the standard columns.
  const [order, setOrder] = useState<string[]>(() => {
    const first = view?.columns ?? [];
    return [...first, ...columns.map((c) => c.key).filter((key) => !first.includes(key))];
  });
  const [ticked, setTicked] = useState<Set<string>>(
    () =>
      new Set(view?.columns ?? columns.filter((c) => !c.key.startsWith("custom.")).map((c) => c.key)),
  );
  const [sortKey, setSortKey] = useState(view?.sort?.key ?? NO_SORT);
  const [dir, setDir] = useState<"asc" | "desc">(view?.sort?.dir ?? "asc");
  const [roleId, setRoleId] = useState(view?.roleId ?? EVERYONE);
  const [isDefault, setIsDefault] = useState(view?.isDefault ?? false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const toggle = (key: string, on: boolean) =>
    setTicked((previous) => {
      const next = new Set(previous);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    const chosen = order.filter(
      (key) => ticked.has(key) || columns.some((c) => c.key === key && c.alwaysVisible),
    );
    if (name.trim() === "") {
      setFieldErrors({ name: ["Enter a name."] });
      return;
    }
    if (chosen.length > VIEW_COLUMNS_MAX) {
      setFieldErrors({ columns: [`Choose ${VIEW_COLUMNS_MAX} columns or fewer.`] });
      return;
    }

    setSaving(true);
    try {
      const result = await saveAction({
        id: view?.id,
        entity,
        name: name.trim(),
        columns: chosen,
        sort: sortKey === NO_SORT ? null : { key: sortKey, dir },
        roleId: roleId === EVERYONE ? null : roleId,
        isDefault,
      });
      if (!result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(adminErrorMessage(result.error));
        return;
      }
      toast.success(view ? "View saved" : "View added");
      onClose();
      router.refresh();
    } catch {
      setFormError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{view ? `Edit ${view.name}` : "Add a view"}</DialogTitle>
          <DialogDescription>Tick the columns to show and put them in order.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          {formError ? <FormErrorBanner message={formError} /> : null}
          <FormField id="view-name" label="Name" required error={fieldErrors.name?.[0]}>
            <Input
              id="view-name"
              value={name}
              maxLength={VIEW_NAME_MAX}
              autoComplete="off"
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={fieldErrors.name ? "view-name-error" : undefined}
              onChange={(e) => setName(e.target.value)}
            />
          </FormField>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Columns</legend>
            {order.map((key, index) => {
              const column = columns.find((c) => c.key === key);
              if (!column) return null;
              const id = `view-column-${key}`;
              return (
                <div key={key} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id={id}
                      className={CHECKBOX}
                      checked={column.alwaysVisible || ticked.has(key)}
                      disabled={column.alwaysVisible}
                      onChange={(e) => toggle(key, e.target.checked)}
                    />
                    <Label htmlFor={id}>
                      {column.label}
                      {column.alwaysVisible ? " (always shown)" : ""}
                    </Label>
                  </div>
                  <OrderButtons
                    name={column.label}
                    index={index}
                    count={order.length}
                    onMove={(step) => setOrder((list) => moved(list, index, step))}
                  />
                </div>
              );
            })}
            {fieldErrors.columns ? (
              <p role="alert" className="text-sm text-destructive">
                {fieldErrors.columns[0]}
              </p>
            ) : null}
          </fieldset>

          <Choice
            id="view-sort"
            label="Sort by"
            value={sortKey}
            error={fieldErrors.sort?.[0]}
            items={[
              { value: NO_SORT, label: "Standard order" },
              ...columns.filter((c) => c.sortable).map((c) => ({ value: c.key, label: c.label })),
            ]}
            onChange={setSortKey}
          />
          {sortKey !== NO_SORT ? (
            <Choice
              id="view-sort-direction"
              label="Direction"
              value={dir}
              items={[
                { value: "asc", label: "Ascending (A to Z, smallest or oldest first)" },
                { value: "desc", label: "Descending (Z to A, largest or newest first)" },
              ]}
              onChange={(value) => setDir(value === "desc" ? "desc" : "asc")}
            />
          ) : null}
          <Choice
            id="view-role"
            label="Who it applies to"
            value={roleId}
            error={fieldErrors.roleId?.[0]}
            items={[
              { value: EVERYONE, label: "Everyone" },
              ...roles.map((r) => ({ value: r.id, label: r.name })),
            ]}
            onChange={setRoleId}
          />

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="view-default"
              className={CHECKBOX}
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            <Label htmlFor="view-default">Open this view by default</Label>
          </div>
          {fieldErrors.isDefault ? (
            <p role="alert" className="text-sm text-destructive">
              {fieldErrors.isDefault[0]}
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : view ? "Save view" : "Add view"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
