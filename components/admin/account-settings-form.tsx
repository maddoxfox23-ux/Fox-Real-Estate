"use client";

import { BookingNotificationsForm } from "@/components/account/booking-notifications-form";
import { adminErrorMessage } from "@/components/admin/admin-shared";
import { useReverifiedAction } from "@/components/admin/use-reverified-action";
import { Card } from "@/components/ui/card";
import type { AccountBookingSettings } from "@/lib/validations/booking-settings";
import type { ActionResult } from "@/lib/validations/result";

type Props = {
  settings: AccountBookingSettings;
  canUpdate: boolean;
  action: (input: AccountBookingSettings) => Promise<ActionResult<unknown>>;
};

/** The existing account booking form, with the password re-confirm prompt and a view-only mode. */
export function AccountSettingsForm({ settings, canUpdate, action: rawAction }: Props) {
  const reverified = useReverifiedAction(rawAction);

  const action = async (input: AccountBookingSettings): Promise<ActionResult<unknown>> => {
    try {
      const result = await reverified(input);
      return result.ok ? result : { ...result, error: adminErrorMessage(result.error) };
    } catch {
      // Closing the password prompt rejects the call.
      return { ok: false, error: "We couldn't confirm it's you, so nothing was saved. Please try again." };
    }
  };

  return (
    <Card className="max-w-2xl px-4 sm:px-5">
      {/* A disabled fieldset turns off every input and the save button inside it. */}
      <fieldset disabled={!canUpdate} className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">Guest booking defaults</legend>
        <BookingNotificationsForm settings={settings} action={action} />
      </fieldset>
    </Card>
  );
}
