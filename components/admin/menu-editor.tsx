"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { CHECKBOX, moved, OrderButtons } from "@/components/admin/order-controls";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { FormErrorBanner } from "@/components/layout/form-kit";
import type { NavRow } from "@/components/nav/nav-order";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/lib/validations/result";
import { NAV_ITEMS } from "@/lib/validations/view-catalog";
import { NAV_LABEL_MAX, type NavItemSetting } from "@/lib/validations/view-types";

type Props = {
  initial: NavRow[];
  customised: boolean;
  canUpdate: boolean;
  saveAction: (items: NavItemSetting[]) => Promise<ActionResult<NavItemSetting[]>>;
  resetAction: () => Promise<ActionResult<null>>;
};

const STANDARD_ROWS: NavRow[] = NAV_ITEMS.map((n) => ({ key: n.key, label: n.label, hidden: false }));

export function MenuEditor(props: Props) {
  const { initial, customised, canUpdate } = props;
  const saveAction = useReverifiedAction(props.saveAction);
  const resetAction = useReverifiedAction(props.resetAction);
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const disabled = !canUpdate || busy;

  const patch = (index: number, change: Partial<NavRow>) =>
    setRows((list) => list.map((row, i) => (i === index ? { ...row, ...change } : row)));

  const run = async (
    call: () => Promise<ActionResult<unknown>>,
    success: string,
    after?: () => void,
  ) => {
    setError(null);
    setBusy(true);
    try {
      const result = await call();
      if (!result.ok) {
        setError(adminErrorMessage(result.error));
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
    <div className="grid max-w-2xl gap-4">
      {error ? <FormErrorBanner message={error} /> : null}

      <ul className="grid overflow-hidden rounded-xl border bg-card shadow-sm">
        {rows.map((row, index) => {
          const item = NAV_ITEMS.find((n) => n.key === row.key);
          const standard = item?.label ?? row.key;
          const hideId = `menu-hide-${row.key}`;
          return (
            <li
              key={row.key}
              className="flex flex-wrap items-center gap-3 border-t px-4 py-3 first:border-t-0"
            >
              <span className="w-24 text-sm font-medium">{standard}</span>
              <Input
                value={row.label}
                maxLength={NAV_LABEL_MAX}
                disabled={disabled}
                placeholder={standard}
                aria-label={`Menu name for ${standard}`}
                className="min-w-40 flex-1"
                onChange={(e) => patch(index, { label: e.target.value })}
              />
              <div className="flex w-28 items-center gap-2 text-sm">
                {item?.canHide ? (
                  <>
                    <input
                      type="checkbox"
                      id={hideId}
                      className={CHECKBOX}
                      checked={row.hidden}
                      disabled={disabled}
                      onChange={(e) => patch(index, { hidden: e.target.checked })}
                    />
                    <Label htmlFor={hideId}>
                      Hide<span className="sr-only"> {standard}</span>
                    </Label>
                  </>
                ) : (
                  <span className="text-muted-foreground">Always shown</span>
                )}
              </div>
              <OrderButtons
                name={standard}
                index={index}
                count={rows.length}
                disabled={disabled}
                onMove={(step) => setRows((list) => moved(list, index, step))}
              />
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        <Button
          type="button"
          disabled={disabled}
          onClick={() =>
            void run(
              () =>
                saveAction(
                  rows.map((row) => ({ key: row.key, label: row.label.trim(), hidden: row.hidden })),
                ),
              "Menu saved",
            )
          }
        >
          {busy ? "Saving..." : "Save menu"}
        </Button>
        {confirmingReset ? (
          <>
            <span className="text-sm">Go back to the standard menu?</span>
            <Button
              type="button"
              variant="destructive"
              disabled={disabled}
              onClick={() => {
                setConfirmingReset(false);
                void run(
                  () => resetAction(),
                  "Menu reset",
                  () => setRows(STANDARD_ROWS),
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
            disabled={disabled || !customised}
            onClick={() => setConfirmingReset(true)}
          >
            Reset to standard
          </Button>
        )}
      </div>
    </div>
  );
}
