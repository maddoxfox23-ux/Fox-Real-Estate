import type { Metadata } from "next";
import { BUSINESS } from "@/components/legal/business-details";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Refund and Cancellation Policy" };

export default function RefundsPage() {
  return (
    <LegalPage title="Refund and Cancellation Policy">
      <h2>Each property sets its own rules</h2>
      <p>
        The rules for the property you are booking are shown on its page before you pay. They are also
        included in the email you receive if the booking is cancelled, and in your booking confirmation
        email. The rules shown when you book are the ones that apply to your booking.
      </p>

      <h2>The standard rules</h2>
      <p>Unless a property sets different ones:</p>
      <ul>
        <li>Cancel 7 or more days before check-in: full refund.</li>
        <li>Cancel 2 to 6 days before check-in: 50% refund.</li>
        <li>Cancel less than 2 days before check-in: no refund.</li>
      </ul>

      <h2>How to cancel</h2>
      <p>
        Contact your host. If you do not know how to reach them, email{" "}
        <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a> with your name, the
        property and your stay dates. There is no online cancel button.
      </p>

      <h2>How refunds are paid</h2>
      <p>
        Refunds go back to the original payment method. They typically take 5 to 10 business days to
        appear, depending on your bank or card company.
      </p>
    </LegalPage>
  );
}
