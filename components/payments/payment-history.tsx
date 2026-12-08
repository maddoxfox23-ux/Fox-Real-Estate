"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { DeletePaymentButton } from "@/components/payments/delete-payment-button";
import { PaymentForm } from "@/components/payments/payment-form";
import { formatCents, formatDate, formatMonth } from "@/lib/format";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentFormInput,
  type RentPayment,
} from "@/lib/validations/payment";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  payments: RentPayment[];
  canDelete: boolean;
  updateAction: (id: string, input: PaymentFormInput) => Promise<ActionResult<RentPayment>>;
  deleteAction: (id: string) => Promise<ActionResult<RentPayment>>;
};

export function PaymentHistory({ payments, canDelete, updateAction, deleteAction }: Props) {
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
          <caption className="sr-only">Payment history</caption>
          <thead className={THEAD}>
            <tr>
              <th scope="col" className={TH}>For month</th>
              <th scope="col" className={TH}>Paid on</th>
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
              const description = `of ${formatCents(payment.amount_cents)} for ${formatMonth(payment.period_month)}`;
              return (
                <tr key={payment.id} className={TR}>
                  <td className={`${TD} whitespace-nowrap`}>{formatMonth(payment.period_month)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{formatDate(payment.paid_on)}</td>
                  <td className={`${TD_NUM} font-medium`}>
                    {payment.edited_at ? (
                      <Badge variant="outline" className="mr-2">
                        Edited
                      </Badge>
                    ) : null}
                    {formatCents(payment.amount_cents)}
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
                        <DeletePaymentButton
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
          <PaymentForm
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
