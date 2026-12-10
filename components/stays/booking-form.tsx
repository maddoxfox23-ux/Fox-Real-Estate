"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { TONE_TEXT } from "@/components/dashboard/stat-card";
import { FormErrorBanner } from "@/components/layout/form-kit";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { formatCents, formatDate } from "@/lib/format";
import { computeQuote, nightsBetween } from "@/lib/validations/checkout-helpers";
import type { CheckoutInput } from "@/lib/validations/checkout";
import type { UnavailableRange } from "@/lib/validations/listing";
import type { ActionResult } from "@/lib/validations/result";
import { cn } from "@/lib/utils";

type StayBookingFormProps = {
  /** Server action passed down from the page (createCheckout). */
  checkoutAction: (input: CheckoutInput) => Promise<ActionResult<{ url: string }>>;
  slug: string;
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxPercent: number;
  maxGuests: number;
  unavailable: UnavailableRange[];
  /** The property's cancellation rules in words; null if they could not be loaded. */
  cancellationText: string | null;
};

const MAX_RECOMMENDED_NIGHTS = 60;
const TERMS_MESSAGE = "Please tick the box to confirm your age and accept the policies before paying.";

function PolicyLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} target="_blank" rel="noopener" className="underline underline-offset-4">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function nextDayIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function StayBookingForm({
  checkoutAction,
  slug,
  nightlyRateCents,
  cleaningFeeCents,
  taxPercent,
  maxGuests,
  unavailable,
  cancellationText,
}: StayBookingFormProps) {
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("1");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsMissing, setTermsMissing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string[]>>({});

  const today = todayIso();
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const hasNights = typeof nights === "number" && nights > 0;

  // Client-side checks for the chosen range (the server re-checks everything).
  let dateError: string | undefined;
  if (checkIn && checkIn < today) {
    dateError = "Check-in can't be in the past.";
  } else if (checkIn && checkOut && checkOut <= checkIn) {
    dateError = "Check-out must be after check-in.";
  } else if (
    checkIn &&
    checkOut &&
    unavailable.some((range) => checkIn < range.checkOut && range.checkIn < checkOut)
  ) {
    dateError = "Some of those nights are already taken. Please choose different dates.";
  }

  const guestCount = Number(guests);
  const guestError =
    guests.trim() === "" || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > maxGuests
      ? `Enter a number of guests from 1 to ${maxGuests}.`
      : undefined;

  const quote =
    hasNights && !dateError
      ? computeQuote({ nightlyRateCents, cleaningFeeCents, taxPercent, nights })
      : null;

  const serverError = (key: string): string | undefined => serverFieldErrors[key]?.[0];

  const describe = (id: string, error: string | undefined, hint?: string): string | undefined => {
    const ids = [hint, error ? `${id}-error` : undefined].filter(Boolean);
    return ids.length > 0 ? ids.join(" ") : undefined;
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);
    setServerFieldErrors({});

    if (!checkIn || !checkOut) {
      setFormError("Choose your check-in and check-out dates.");
      return;
    }
    if (dateError || !hasNights) {
      setFormError(dateError ?? "Check-out must be after check-in.");
      return;
    }
    if (guestError) {
      setFormError(guestError);
      return;
    }
    if (name.trim() === "" || email.trim() === "") {
      setFormError("Please enter your name and email.");
      return;
    }
    if (!acceptedTerms) {
      setTermsMissing(true);
      setFormError(TERMS_MESSAGE);
      return;
    }

    setSubmitting(true);
    try {
      const result = await checkoutAction({
        slug,
        checkIn,
        checkOut,
        guests: guestCount,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() === "" ? undefined : phone.trim(),
        website,
        acceptedTerms,
      });
      if (!result.ok) {
        setFormError(result.error);
        setServerFieldErrors(result.fieldErrors ?? {});
        setSubmitting(false);
        return;
      }
      // Keep the loading state while the browser navigates to Stripe.
      window.location.assign(result.data.url);
    } catch {
      setFormError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  };

  const termsError = serverError("acceptedTerms") ?? (termsMissing ? TERMS_MESSAGE : undefined);
  const checkInError = dateError && !(checkOut && checkOut <= checkIn) ? dateError : serverError("checkIn");
  const checkOutError = dateError && checkOut && checkOut <= checkIn ? dateError : serverError("checkOut");

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-label="Book this stay">
      {formError ? <FormErrorBanner message={formError} /> : null}

      <FormField id="stay-check-in" label="Check-in" required error={checkInError}>
        <Input
          id="stay-check-in"
          type="date"
          min={today}
          value={checkIn}
          onChange={(e) => {
            const value = e.target.value;
            setCheckIn(value);
            if (value && checkOut && checkOut <= value) setCheckOut(nextDayIso(value));
          }}
          aria-invalid={checkInError ? true : undefined}
          aria-describedby={describe("stay-check-in", checkInError)}
          autoComplete="off"
        />
      </FormField>

      <FormField
        id="stay-check-out"
        label="Check-out"
        required
        helper="The check-out day itself stays free for the next guest."
        error={checkOutError}
      >
        <Input
          id="stay-check-out"
          type="date"
          min={checkIn ? nextDayIso(checkIn) : nextDayIso(today)}
          value={checkOut}
          onChange={(e) => setCheckOut(e.target.value)}
          aria-invalid={checkOutError ? true : undefined}
          aria-describedby={describe("stay-check-out", checkOutError, "stay-check-out-hint")}
          autoComplete="off"
        />
      </FormField>

      <FormField
        id="stay-guests"
        label={`Guests (1 to ${maxGuests})`}
        required
        error={serverError("guests") ?? (guests !== "1" ? guestError : undefined)}
      >
        <Input
          id="stay-guests"
          type="number"
          inputMode="numeric"
          min={1}
          max={maxGuests}
          step={1}
          value={guests}
          onChange={(e) => setGuests(e.target.value)}
          aria-invalid={guestError && guests !== "1" ? true : undefined}
          aria-describedby={describe("stay-guests", serverError("guests") ?? (guests !== "1" ? guestError : undefined))}
        />
      </FormField>

      <p className="text-xs text-muted-foreground">
        We use your contact details to manage your booking and email you about your stay. See our{" "}
        <PolicyLink href="/privacy">Privacy Policy</PolicyLink>.
      </p>

      <FormField id="stay-name" label="Full name" required error={serverError("name")}>
        <Input
          id="stay-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          autoComplete="name"
          aria-invalid={serverError("name") ? true : undefined}
          aria-describedby={describe("stay-name", serverError("name"))}
        />
      </FormField>

      <FormField id="stay-email" label="Email" required error={serverError("email")}>
        <Input
          id="stay-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={320}
          autoComplete="email"
          aria-invalid={serverError("email") ? true : undefined}
          aria-describedby={describe("stay-email", serverError("email"))}
        />
      </FormField>

      <FormField id="stay-phone" label="Phone (optional)" error={serverError("phone")}>
        <Input
          id="stay-phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          maxLength={40}
          autoComplete="tel"
          aria-invalid={serverError("phone") ? true : undefined}
          aria-describedby={describe("stay-phone", serverError("phone"))}
        />
      </FormField>

      {/* Honeypot: hidden from sight and from assistive tech; real guests never fill it in. */}
      <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
        <label htmlFor="stay-website">Leave this field empty</label>
        <input
          id="stay-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div aria-live="polite" className="grid gap-2 rounded-lg bg-muted/50 px-3 py-3 text-sm">
        {quote && hasNights ? (
          <>
            <p className="font-medium">
              {formatDate(checkIn)} to {formatDate(checkOut)}
            </p>
            <dl className="grid gap-1">
              <div className="flex justify-between gap-3">
                <dt>
                  {formatCents(nightlyRateCents)} x {nights} {nights === 1 ? "night" : "nights"}
                </dt>
                <dd className="tabular-nums">{formatCents(nightlyRateCents * nights)}</dd>
              </div>
              {cleaningFeeCents > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt>Cleaning fee</dt>
                  <dd className="tabular-nums">{formatCents(cleaningFeeCents)}</dd>
                </div>
              ) : null}
              {taxPercent > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt>Taxes ({taxPercent}%)</dt>
                  <dd className="tabular-nums">{formatCents(quote.taxCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatCents(quote.totalCents)}</dd>
              </div>
            </dl>
            {nights > MAX_RECOMMENDED_NIGHTS ? (
              <p className="text-xs text-muted-foreground">
                That is a long stay. If anything looks off, please contact the host before paying.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground">Choose your dates to see the price.</p>
        )}
      </div>

      <div className="grid gap-1 text-sm">
        <h3 className="font-medium">Cancellation rules</h3>
        {cancellationText ? (
          <p className="text-muted-foreground">{cancellationText}</p>
        ) : (
          <p className="text-muted-foreground">
            See our <PolicyLink href="/refunds">Refund Policy</PolicyLink>.
          </p>
        )}
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-start gap-2">
          <input
            id="stay-terms"
            type="checkbox"
            required
            checked={acceptedTerms}
            onChange={(e) => {
              setAcceptedTerms(e.target.checked);
              setTermsMissing(false);
              setServerFieldErrors((errors) => ({ ...errors, acceptedTerms: [] }));
            }}
            aria-invalid={termsError ? true : undefined}
            aria-describedby={describe("stay-terms", termsError)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <label htmlFor="stay-terms">
            I am 18 or older and I agree to the <PolicyLink href="/terms">Terms</PolicyLink>,{" "}
            <PolicyLink href="/privacy">Privacy Policy</PolicyLink> and{" "}
            <PolicyLink href="/refunds">Refund Policy</PolicyLink>
          </label>
        </div>
        {termsError ? (
          <p id="stay-terms-error" role="alert" className={cn("text-sm", TONE_TEXT.danger)}>
            {termsError}
          </p>
        ) : null}
      </div>

      <Button type="submit" disabled={submitting} className="w-full">
        {submitting ? "Taking you to payment..." : "Continue to payment"}
      </Button>
      <p className="text-xs text-muted-foreground">
        You will be redirected to Stripe to pay securely. Your dates are held for 30 minutes.
      </p>
    </form>
  );
}
