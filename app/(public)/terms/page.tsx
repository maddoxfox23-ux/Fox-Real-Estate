import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/components/legal/business-details";
import { LegalPage } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p>
        These terms apply when you use this site, run by {BUSINESS.name} (&quot;we&quot;), whether you
        hold an account or book a stay. By using it you agree to them.
      </p>

      <h2>Accounts</h2>
      <ul>
        <li>You must be 18 or older.</li>
        <li>Give accurate information and keep your sign-in details to yourself.</li>
        <li>
          You are responsible for what happens under your account, and for who you invite to share it.
        </li>
        <li>
          If you enter information about other people, such as tenants or guests, you must have the right
          to do so and must handle it lawfully.
        </li>
        <li>We may suspend or close access for accounts that break these terms.</li>
      </ul>

      <h2>Acceptable use</h2>
      <p>Do not:</p>
      <ul>
        <li>break the law, including housing and anti-discrimination laws;</li>
        <li>post false, misleading or offensive listings or content;</li>
        <li>make bookings you do not intend to keep, or use someone else&apos;s payment details;</li>
        <li>try to get into data or accounts that are not yours, or disrupt the site.</li>
      </ul>

      <h2>Bookings and payment</h2>
      <ul>
        <li>You must be 18 or older to book.</li>
        <li>
          Prices are in US dollars. The nightly rate, cleaning fee, taxes and total are shown before you
          pay.
        </li>
        <li>
          Payment is taken through Stripe. Your dates are held for a short time while you pay, and the
          booking is confirmed once payment succeeds.
        </li>
        <li>Follow the property&apos;s check-in and check-out times and guest limit.</li>
      </ul>

      <h2>Paid subscriptions</h2>
      <p>
        Accounts can use the free Starter plan or buy a paid plan (Pro or Portfolio).{" "}
        <strong>The points below are draft wording that the operator still needs to confirm.</strong>
      </p>
      <ul>
        <li>
          Paid plans are billed through Stripe, in US dollars, every month or every year. The price and
          billing interval are shown before you pay. A yearly plan is charged for the whole year up front.
        </li>
        <li>
          <strong>Subscriptions renew automatically</strong> at the end of each period, and your payment
          method is charged again, until you cancel.
        </li>
        <li>
          An account owner can cancel at any time from the Billing page. You keep the paid plan until the
          end of the period you have paid for.
        </li>
        <li>We do not refund partial periods, except where the law requires it.</li>
        <li>
          If we change a price, we will tell you in advance. The new price applies from a later renewal,
          and you can cancel before then.
        </li>
        <li>
          Each plan has limits and features. Moving to a lower plan does not delete your data, but you
          cannot add more than the new plan allows. Moving to Starter unpublishes your listings.
        </li>
      </ul>

      <h2>Cancellations and refunds of stays</h2>
      <p>
        Cancellations and refunds follow the rules of the property you book. The rules shown when you book are the ones that
        apply. See the{" "}
        <Link href="/refunds">Refund and Cancellation Policy</Link>.
      </p>

      <h2>Content and photos</h2>
      <p>
        The site and its software belong to us or our licensors. Property owners keep their rights to the
        photos and text they upload. By uploading, you confirm you own them or have permission to use
        them, and you allow us to store and display them to run the service.
      </p>

      <h2>Disclaimers</h2>
      <p>
        The site is provided &quot;as is&quot; and &quot;as available&quot;. To the extent the law allows,
        we make no warranties, including that the site will be uninterrupted or error-free, or that
        listings are complete or accurate. Reports and figures are not tax, legal or financial advice.
      </p>

      <h2>Limitation of liability</h2>
      <p>
        To the extent the law allows, we are not liable for indirect, incidental or consequential losses,
        and our total liability for a claim is limited to the amount you paid through the site for the
        booking or service the claim is about. Nothing here limits rights or liability that cannot legally
        be limited.
      </p>

      <h2>Governing law</h2>
      <p>These terms are governed by the laws of the State of {BUSINESS.governingState}.</p>

      <h2>Privacy, changes and contact</h2>
      <p>
        Our <Link href="/privacy">Privacy Policy</Link> explains how we handle information. If these terms
        change, we will post the new version here with a new effective date. Contact:{" "}
        <a href={`mailto:${BUSINESS.contactEmail}`}>{BUSINESS.contactEmail}</a>, {BUSINESS.name},{" "}
        {BUSINESS.mailingAddress}.
      </p>
    </LegalPage>
  );
}
