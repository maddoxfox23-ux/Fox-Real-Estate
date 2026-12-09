"use client";

import { useState } from "react";
import {
  actionBadgeVariant,
  actionLabel,
  asRecord,
  entityLabel,
  fieldLabel,
  formatWhen,
} from "@/components/admin/admin-shared";
import { TABLE, TD, TH, THEAD, TR, TableWrap } from "@/components/layout/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AuditRow } from "@/lib/validations/admin-types";

function ValueView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">(empty)</span>;
  }
  if (typeof value === "boolean") return <>{value ? "Yes" : "No"}</>;
  if (typeof value === "number") return <>{value}</>;
  if (typeof value === "string") return <span className="break-words">{value}</span>;
  if (depth >= 3) return <span className="break-all">{JSON.stringify(value)}</span>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground">(none)</span>;
    return (
      <ul className="grid list-disc gap-0.5 pl-4">
        {value.map((item, i) => (
          <li key={i}>
            <ValueView value={item} depth={depth + 1} />
          </li>
        ))}
      </ul>
    );
  }
  const record = asRecord(value);
  if (record) {
    const entries = Object.entries(record);
    if (entries.length === 0) return <span className="text-muted-foreground">(empty)</span>;
    return (
      <dl className="grid gap-1">
        {entries.map(([key, inner]) => (
          <div key={key}>
            <dt className="text-xs text-muted-foreground">{fieldLabel(key)}</dt>
            <dd>
              <ValueView value={inner} depth={depth + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <>{String(value)}</>;
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Which fields to show: what the log says changed, else every field that differs or exists. */
function diffKeys(row: AuditRow, before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  if (row.changedKeys && row.changedKeys.length > 0) return [...row.changedKeys];
  const keys = new Set<string>([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const all = [...keys];
  return before && after ? all.filter((k) => !sameValue(before[k], after[k])) : all;
}

function DiffDialog({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  const before = row ? asRecord(row.oldData) : null;
  const after = row ? asRecord(row.newData) : null;
  const keys = row ? diffKeys(row, before, after) : [];

  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        {row ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {actionLabel(row.action)} {entityLabel(row.entity).toLowerCase()}
              </DialogTitle>
              <DialogDescription>
                By {row.actorLabel} on {formatWhen(row.changedAt)}. Record ID: {row.recordId}
              </DialogDescription>
            </DialogHeader>
            {keys.length === 0 ? (
              <p className="text-sm text-muted-foreground">No field details were recorded for this change.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[480px] text-sm">
                  <caption className="sr-only">Values before and after this change</caption>
                  <thead className={THEAD}>
                    <tr>
                      <th scope="col" className={TH}>Field</th>
                      <th scope="col" className={TH}>Before</th>
                      <th scope="col" className={TH}>After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map((key) => (
                      <tr key={key} className="border-t align-top even:bg-muted/30">
                        <th scope="row" className="px-4 py-2.5 text-left font-medium">
                          {fieldLabel(key)}
                        </th>
                        <td className="px-4 py-2.5">
                          <ValueView value={before ? before[key] : null} />
                        </td>
                        <td className="px-4 py-2.5">
                          <ValueView value={after ? after[key] : null} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function AuditTable({ rows }: { rows: AuditRow[] }) {
  const [selected, setSelected] = useState<AuditRow | null>(null);

  return (
    <>
      <TableWrap>
        <table className={`${TABLE} min-w-[820px]`}>
          <caption className="sr-only">Audit log. Select a row to see what changed.</caption>
          <thead className={THEAD}>
            <tr>
              <th scope="col" className={TH}>When</th>
              <th scope="col" className={TH}>Who</th>
              <th scope="col" className={TH}>What</th>
              <th scope="col" className={TH}>Action</th>
              <th scope="col" className={TH}>Changed fields</th>
              <th scope="col" className={TH}>
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={`${TR} cursor-pointer`} onClick={() => setSelected(row)}>
                <td className={`${TD} whitespace-nowrap`}>{formatWhen(row.changedAt)}</td>
                <td className={TD}>{row.actorLabel}</td>
                <td className={TD}>
                  <span className="font-medium">{entityLabel(row.entity)}</span>
                  <span className="block max-w-[14ch] truncate text-xs text-muted-foreground" title={row.recordId ?? undefined}>
                    {row.recordId}
                  </span>
                </td>
                <td className={TD}>
                  <Badge variant={actionBadgeVariant(row.action)}>{actionLabel(row.action)}</Badge>
                </td>
                <td className={`${TD} text-muted-foreground`}>
                  {row.changedKeys && row.changedKeys.length > 0
                    ? row.changedKeys.map(fieldLabel).join(", ")
                    : "—"}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(row);
                    }}
                    aria-label={`View details: ${row.actorLabel} ${actionLabel(row.action).toLowerCase()} ${entityLabel(row.entity).toLowerCase()} on ${formatWhen(row.changedAt)}`}
                  >
                    Details
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <DiffDialog row={selected} onClose={() => setSelected(null)} />
    </>
  );
}
