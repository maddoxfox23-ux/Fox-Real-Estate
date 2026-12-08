"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { RECEIPT_ACCEPT, checkReceiptFile, type Expense } from "@/lib/validations/expense";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  expenseId: string;
  receiptFileName: string | null;
  uploadAction: (expenseId: string, formData: FormData) => Promise<ActionResult<Expense>>;
  removeAction: (expenseId: string) => Promise<ActionResult<Expense>>;
};

export function ReceiptSection({ expenseId, receiptFileName, uploadAction, removeAction }: Props) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [uploading, startUpload] = useTransition();
  const [removing, startRemove] = useTransition();

  const upload = () => {
    setError(null);
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("Choose a file");
      return;
    }
    const problem = checkReceiptFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    startUpload(async () => {
      const fd = new FormData();
      fd.append("file", file);
      const result = await uploadAction(expenseId, fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (inputRef.current) inputRef.current.value = "";
      toast.success(receiptFileName ? "Receipt replaced" : "Receipt uploaded");
      router.refresh();
    });
  };

  const remove = () => {
    setRemoveError(null);
    startRemove(async () => {
      const result = await removeAction(expenseId);
      if (!result.ok) {
        setRemoveError(result.error);
        return;
      }
      toast.success("Receipt removed");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <section
      aria-label="Receipt"
      className="grid max-w-2xl gap-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <h2 className="text-base font-semibold tracking-tight">Receipt</h2>
      {receiptFileName ? (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <span>
            Current file: <span className="font-medium">{receiptFileName}</span>
          </span>
          <a
            href={`/api/expenses/${expenseId}/receipt`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`View receipt ${receiptFileName} (opens in a new tab)`}
            className="font-medium text-primary underline underline-offset-4"
          >
            View receipt
          </a>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No receipt attached.</p>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={`receipt-file-${expenseId}`}>
          {receiptFileName ? "Replace receipt" : "Attach receipt"}
        </Label>
        <Input
          id={`receipt-file-${expenseId}`}
          ref={inputRef}
          type="file"
          accept={RECEIPT_ACCEPT}
          aria-describedby={`receipt-hint-${expenseId}${error ? ` receipt-error-${expenseId}` : ""}`}
          aria-invalid={error ? true : undefined}
        />
        <p id={`receipt-hint-${expenseId}`} className="text-sm text-muted-foreground">
          PDF, JPG, PNG or WEBP, up to 5 MB.
        </p>
        {error ? (
          <p
            id={`receipt-error-${expenseId}`}
            role="alert"
            className={cn("text-sm", TONE_TEXT.danger)}
          >
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" variant="outline" onClick={upload} disabled={uploading}>
          {uploading ? "Uploading..." : receiptFileName ? "Replace" : "Upload"}
        </Button>
        {receiptFileName ? (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button type="button" variant="destructive" />}>
              Remove receipt
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Remove this receipt?</DialogTitle>
                <DialogDescription>
                  {receiptFileName} will be removed from this expense.
                </DialogDescription>
              </DialogHeader>
              {removeError ? (
                <p role="alert" className="text-sm text-destructive">
                  {removeError}
                </p>
              ) : null}
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <Button variant="destructive" onClick={remove} disabled={removing}>
                  {removing ? "Removing..." : "Remove"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>
    </section>
  );
}
