"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { Label } from "@/components/ui/label";
import { formatCents, formatDate } from "@/lib/format";
import type { ActionResult } from "@/lib/validations/result";

export type CancellationPreview = {
  isOnline: boolean;
  status: string;
  checkIn: string;
  paidCents: number;
  refundedCents: number;
  refundableCents: number;
  policyRefundCents: number;
  daysUntilCheckIn: number;
  policy: { fullRefundDays: number; partialRefundDays: number; partialRefundPercent: number };
};

export type CancelChoice = "policy" | "full" | "none";

type Props = {
  bookingId: string;
  guestName: string;
  getPreview: (bookingId: string) => Promise<ActionResult<CancellationPreview>>;
  cancel: (
    bookingId: string,
    choice: CancelChoice,
  ) => Promise<ActionResult<{ refundedCents: number; warning?: string }>>;
};

export function CancelBookingDialog({ bookingId, guestName, getPreview, cancel }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<CancellationPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<CancelChoice>("policy");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ refundedCents: number; warning?: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open || done) return;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setPreview(null);
    setChoice("policy");
    getPreview(bookingId)
      .then((result) => {
        if (!active) return;
        if (result.ok) setPreview(result.data);
        else setLoadError(result.error);
      })
      .catch(() => {
        if (active) setLoadError("We couldn't load the refund details. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, done, bookingId, getPreview]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setError(null);
      if (done) {
        setDone(null);
        router.refresh();
      }
    }
  };

  const showChoices = preview !== null && preview.isOnline && preview.paidCents > 0 && preview.refundableCents > 0;

  const confirm = () => {
    setError(null);
    startTransition(async () => {
      const result = await cancel(bookingId, showChoices ? choice : "none");
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Booking cancelled");
      setDone(result.data);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger render={<Button variant="destructive" />}>Cancel booking</DialogTrigger>
      <DialogContent>
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>Booking cancelled</DialogTitle>
              <DialogDescription>The dates for {guestName} are free again.</DialogDescription>
            </DialogHeader>
            <p role="status" className="text-sm">
              {done.refundedCents > 0
                ? `${formatCents(done.refundedCents)} was refunded to the guest's card.`
                : "No refund was issued."}
            </p>
            {done.warning ? (
              <p role="alert" className="text-sm text-destructive">
                {done.warning}
              </p>
            ) : null}
            <DialogFooter>
              <DialogClose render={<Button />}>Done</DialogClose>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Cancel this booking?</DialogTitle>
              <DialogDescription>
                {guestName}&apos;s booking will be cancelled and the dates will be freed up. This can&apos;t be
                undone.
              </DialogDescription>
            </DialogHeader>

            {loading ? (
              <p role="status" className="text-sm text-muted-foreground">
                Loading refund details...
              </p>
            ) : null}
            {loadError ? (
              <p role="alert" className="text-sm text-destructive">
                {loadError}
              </p>
            ) : null}

            {preview ? (
              <div className="grid gap-3 text-sm">
                {preview.paidCents > 0 ? (
                  <dl className="grid gap-1 rounded-lg bg-muted/50 p-3">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Amount paid</dt>
                      <dd className="font-medium tabular-nums">{formatCents(preview.paidCents)}</dd>
                    </div>
                    {preview.refundedCents > 0 ? (
                      <div className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">Already refunded</dt>
                        <dd className="font-medium tabular-nums">{formatCents(preview.refundedCents)}</dd>
                      </div>
                    ) : null}
                    {showChoices ? (
                      <>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">Refund under your policy</dt>
                          <dd className="font-medium tabular-nums">{formatCents(preview.policyRefundCents)}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">Most you can refund</dt>
                          <dd className="font-medium tabular-nums">{formatCents(preview.refundableCents)}</dd>
                        </div>
                      </>
                    ) : null}
                  </dl>
                ) : null}

                {showChoices ? (
                  <>
                    <p className="text-muted-foreground">
                      Check-in is {formatDate(preview.checkIn)}, which is{" "}
                      {preview.daysUntilCheckIn} {preview.daysUntilCheckIn === 1 ? "day" : "days"} away.
                    </p>
                    <fieldset className="grid gap-2" disabled={pending}>
                      <legend className="mb-1 font-medium">How much should the guest get back?</legend>
                      {(
                        [
                          ["policy", `Refund per policy (${formatCents(preview.policyRefundCents)})`],
                          ["full", `Refund everything (${formatCents(preview.refundableCents)})`],
                          ["none", "No refund"],
                        ] as const
                      ).map(([value, label]) => (
                        <div key={value} className="flex items-center gap-2">
                          <input
                            type="radio"
                            id={`cancel-choice-${value}`}
                            name="cancel-choice"
                            value={value}
                            checked={choice === value}
                            onChange={() => setChoice(value)}
                            className="size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                          />
                          <Label htmlFor={`cancel-choice-${value}`}>{label}</Label>
                        </div>
                      ))}
                    </fieldset>
                  </>
                ) : (
                  <p className="text-muted-foreground">
                    {preview.isOnline
                      ? "There is no payment to refund for this booking."
                      : "This booking wasn't paid online, so no automatic refund is made. Refund the guest yourself if needed."}
                  </p>
                )}
              </div>
            ) : null}

            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}

            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Keep booking</DialogClose>
              <Button variant="destructive" onClick={confirm} disabled={pending || loading || preview === null}>
                {pending ? "Cancelling..." : "Cancel booking"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
