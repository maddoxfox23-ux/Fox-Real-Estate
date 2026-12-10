import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/components/legal/business-details";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        This policy explains what information {BUSINESS.name} (&quot;we&quot;) handles when you use this
        site to manage properties or to book a stay.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account holders:</strong> your name and email address, through our sign-in provider,
          Clerk.
        </li>
        <li>
          <strong>Guests who book a stay:</strong> your name, email address, phone number (optional),
          number of guests and stay dates, plus the price and payment status of the booking.
        </li>
        <li>
          <strong>Payments:</strong> card payments are handled by Stripe on its own payment page. Card
          numbers never reach us. We keep a record of amounts paid and refunded.
        </li>
        <li>
          <strong>Subscriptions:</strong> if you buy a paid plan, we send Stripe your account email
          address, and you enter your payment details on Stripe&apos;s pages. We keep Stripe&apos;s customer
          and subscription reference numbers, your plan, billing interval, subscription status and renewal
          or end date.
        </li>
        <li>
          <strong>Records entered by property owners:</strong> information about tenants (such as name,
          email, phone and notes), leases, bookings, expenses, receipts and photos, including any extra
          fields an owner chooses to add.
        </li>
        <li>
          <strong>Abuse prevention:</strong> when someone starts a booking we count attempts by email
          address and by a scrambled (hashed) version of the internet (IP) address, to limit repeated
          requests.
        </li>
        <li>
          <strong>Change history:</strong> an audit log records changes made to account records, such as
          who changed a property, lease or tenant and when.
        </li>
      </ul>

      <h2>How we use it</h2>
      <p>
        We use this information to run accounts, take and manage bookings, process payments and
        refunds, send emails about your booking, prevent misuse and keep records. We do not use
        analytics or advertising trackers, we do not send marketing email and we do not sell your data.
      </p>

      <h2>Who can see it</h2>
      <p>
        If you book a stay, the people who manage that property can see your booking details. If you are
        a tenant, the property owner who entered your record, and the people they share their account
        with, can see it.
      </p>
      <p>We rely on these service providers, which process data so the site can work:</p>
      <ul>
        <li>Clerk: sign-in and account profiles</li>
        <li>Supabase: database and file storage</li>
        <li>Stripe: payments, refunds and subscription billing</li>
        <li>Resend: sending email</li>
      </ul>
      <p>Each provider also handles data under its own privacy terms.</p>
      <p>
        The pricing section of our home page loads a background picture from cdn.21st.dev, a third party.
        Like any web server it receives your internet (IP) address and browser details when the picture
        loads.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          A guest&apos;s name, email, phone number and booking notes are anonymized once the retention
          period set by the property owner has passed after check-out (24 months unless the owner sets a
          different period). This happens when our cleanup process runs, so it may not be on the exact
          day. Dates, amounts and payment records are kept.
        </li>
        <li>
          The cleanup does not clear extra fields an owner has added to a booking, or copies held by the
          service providers above.
        </li>
        <li>
          Tenant records and account information have no automatic deletion period. The audit log keeps
          earlier copies of records, including tenant contact details, and is not edited or deleted in
          normal operation.
        </li>
      </ul>

      <h2>Your choices: access, correction and deletion</h2>
      <p>
        To ask for a copy of your information, a correction or deletion, email{" "}
        <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a>. Requests are handled by
        a person; there is no self-service tool for this. We may need to confirm who you are, and we may
        have to keep some records, for example payment records or the audit log. If a property owner
        entered your information, we may need to pass your request to them.
      </p>

      <h2>Minors</h2>
      <p>You must be 18 or older to book a stay or hold an account.</p>

      <h2>Cookies</h2>
      <p>
        See our <Link href="/cookies">Cookie Policy</Link>.
      </p>

      <h2>Changes and contact</h2>
      <p>
        If this policy changes, we will post the new version here with a new effective date. Questions go
        to <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a> or {BUSINESS.name},{" "}
        {BUSINESS.mailingAddress}.
      </p>
    </LegalPage>
  );
}
