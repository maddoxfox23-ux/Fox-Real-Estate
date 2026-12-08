"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BookingPaymentForm } from "@/components/booking-payments/booking-payment-form";
import {
  EmptyState,
  TABLE,
  TD,
  TD_ACTIONS,
  TD_NUM,
  TH,
  THEAD,
  TH_NUM,
  TR,
  TableWrap,
} from "@/components/layout/data-table";
import { DeleteBookingPaymentButton } from "@/components/booking-payments/delete-booking-payment-button";
import { formatCents, formatDate } from "@/lib/format";
import {
  BOOKING_PAYMENT_KIND_LABELS,
  type BookingPayment,
  type BookingPaymentFormInput,
} from "@/lib/validations/booking-payment";
import { PAYMENT_METHOD_LABELS } from "@/lib/validations/payment";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  payments: BookingPayment[];
  canDelete: boolean;
  updateAction: (
    id: string,
    input: BookingPaymentFormInput,
  ) => Promise<ActionResult<BookingPayment>>;
  deleteAction: (id: string) => Promise<ActionResult<BookingPayment>>;
};

function signedCents(payment: BookingPayment): string {
  return payment.kind === "refund"
    ? `-${formatCents(payment.amount_cents)}`
    : formatCents(payment.amount_cents);
}

export function BookingPaymentHistory({ payments, canDelete, updateAction, deleteAction }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = payments.find((p) => p.id === editingId) ?? null;

  if (payments.length === 0) {
    return (
      <EmptyState
        title="No payments yet"
        description="Use the form above to record the first payment."
      />
    );
  }

  return (
    <div className="grid gap-4">
      <TableWrap>
        <table className={TABLE}>
          <caption className="sr-only">Booking payment history</caption>
          <thead className={THEAD}>
            <tr>
              <th scope="col" className={TH}>Paid on</th>
              <th scope="col" className={TH}>Type</th>
              <th scope="col" className={TH_NUM}>Amount</th>
              <th scope="col" className={TH}>Method</th>
              <th scope="col" className={TH}>Note</th>
              <th scope="col" className={TH}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const description = `(${BOOKING_PAYMENT_KIND_LABELS[payment.kind].toLowerCase()} of ${signedCents(payment)} on ${formatDate(payment.paid_on)})`;
              return (
                <tr key={payment.id} className={TR}>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(payment.paid_on)}</td>
                  <td className={TD}>{BOOKING_PAYMENT_KIND_LABELS[payment.kind]}</td>
                  <td className={`${TD_NUM} font-medium`}>
                    {payment.edited_at ? (
                      <Badge variant="outline" className="mr-2">
                        Edited
                      </Badge>
                    ) : null}
                    {signedCents(payment)}
                  </td>
                  <td className={TD}>{PAYMENT_METHOD_LABELS[payment.method]}</td>
                  <td className={TD}>{payment.note ?? "—"}</td>
                  <td className={TD_ACTIONS}>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Edit payment ${description}`}
                        onClick={() => setEditingId(payment.id)}
                      >
                        Edit
                      </Button>
                      {canDelete ? (
                        <DeleteBookingPaymentButton
                          id={payment.id}
                          description={description}
                          action={deleteAction}
                        />
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>

      {editing ? (
        <section
          aria-label="Edit payment"
          className="grid gap-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
        >
          <h3 className="font-medium">Edit payment</h3>
          <p className="text-sm text-muted-foreground">
            Changes are recorded in the payment history log.
          </p>
          <BookingPaymentForm
            key={editing.id}
            payment={editing}
            action={updateAction.bind(null, editing.id)}
            onDone={() => setEditingId(null)}
            onCancel={() => setEditingId(null)}
          />
        </section>
      ) : null}
    </div>
  );
}
