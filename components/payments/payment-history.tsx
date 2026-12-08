"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
    return <p className="text-sm text-muted-foreground">No payments recorded yet.</p>;
  }

  return (
    <div className="grid gap-4">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <caption className="sr-only">Payment history</caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">For month</th>
              <th scope="col" className="px-4 py-2 font-medium">Paid on</th>
              <th scope="col" className="px-4 py-2 font-medium">Amount</th>
              <th scope="col" className="px-4 py-2 font-medium">Method</th>
              <th scope="col" className="px-4 py-2 font-medium">Note</th>
              <th scope="col" className="px-4 py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => {
              const description = `of ${formatCents(payment.amount_cents)} for ${formatMonth(payment.period_month)}`;
              return (
                <tr key={payment.id} className="border-t">
                  <td className="px-4 py-2">{formatMonth(payment.period_month)}</td>
                  <td className="px-4 py-2">{formatDate(payment.paid_on)}</td>
                  <td className="px-4 py-2 font-medium">
                    {formatCents(payment.amount_cents)}
                    {payment.edited_at ? (
                      <Badge variant="outline" className="ml-2">
                        Edited
                      </Badge>
                    ) : null}
                  </td>
                  <td className="px-4 py-2">{PAYMENT_METHOD_LABELS[payment.method]}</td>
                  <td className="px-4 py-2">{payment.note ?? "—"}</td>
                  <td className="px-4 py-2">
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
      </div>

      {editing ? (
        <section aria-label="Edit payment" className="grid gap-3 rounded-lg border p-4">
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
