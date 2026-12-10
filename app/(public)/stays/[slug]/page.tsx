import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImageOff, Users } from "lucide-react";
import { createCheckout } from "@/actions/public-checkout";
import { getStay, getStayCancellationPolicy, getStayUnavailableDates } from "@/actions/public-stays";
import { AvailabilityCalendar } from "@/components/stays/availability-calendar";
import { StayBookingForm } from "@/components/stays/booking-form";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatCents } from "@/lib/format";
import { describeCancellationPolicy } from "@/lib/validations/cancellation-text";
import type { CancellationPolicy } from "@/lib/validations/listing";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

/** "15:00" or "15:00:00" -> "3:00 PM". */
function formatTime(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${match[2]} ${suffix}`;
}

export default async function StayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const end = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  // Independent calls (dates and policy need only the slug): run together.
  const [result, datesResult, policyResult] = await Promise.all([
    getStay(slug),
    getStayUnavailableDates(slug, today, end),
    getStayCancellationPolicy(slug),
  ]);
  if (!result.ok || result.data === null) notFound();
  const stay = result.data;
  const policy: CancellationPolicy | null = policyResult.ok ? policyResult.data : null;

  const [cover, ...rest] = stay.photos;

  return (
    <div className="grid gap-8">
      <div className="grid gap-2">
        <Link href="/stays" className="w-fit text-sm text-muted-foreground underline underline-offset-4">
          Back to all stays
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{stay.title}</h1>
        <p className="text-sm text-muted-foreground">
          {stay.city}, {stay.state}
        </p>
      </div>

      <section aria-label="Photos" className="grid gap-2">
        {cover ? (
          <>
            {/* eslint-disable @next/next/no-img-element */}
            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-muted sm:aspect-[16/9]">
              <img src={cover.url} alt={cover.altText ?? stay.title} className="absolute inset-0 size-full object-cover" fetchPriority="high" decoding="async" />
            </div>
            {rest.length > 0 ? (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {rest.map((photo, i) => (
                  <li key={`${photo.url}-${i}`} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                    <img
                      src={photo.url}
                      alt={photo.altText ?? `${stay.title}, photo ${i + 2}`}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover"
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {/* eslint-enable @next/next/no-img-element */}
          </>
        ) : (
          <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-1 rounded-xl bg-muted text-sm text-muted-foreground">
            <ImageOff className="size-6" aria-hidden="true" />
            No photos yet
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-8">
          <section aria-labelledby="about-heading" className="grid gap-2">
            <h2 id="about-heading" className="text-lg font-semibold tracking-tight">
              About this place
            </h2>
            <p className="whitespace-pre-line text-sm leading-relaxed break-words">{stay.description}</p>
          </section>

          <section aria-labelledby="availability-heading" className="grid gap-3">
            <h2 id="availability-heading" className="text-lg font-semibold tracking-tight">
              Availability
            </h2>
            <p className="text-sm text-muted-foreground">The next 12 months. Struck-through days are already taken.</p>
            {datesResult.ok ? (
              <AvailabilityCalendar ranges={datesResult.data} today={today} />
            ) : (
              <p role="alert" className="text-sm text-muted-foreground">
                We couldn&apos;t load availability right now. Please refresh the page to try again.
              </p>
            )}
          </section>
        </div>

        <aside aria-label="Price and booking" className="lg:sticky lg:top-6 lg:self-start">
          <Card className="gap-3 px-4">
            <p>
              <span className="text-2xl font-semibold tabular-nums">{formatCents(stay.nightlyRateCents)}</span>
              <span className="text-muted-foreground"> / night</span>
            </p>
            <ul className="grid gap-1 text-sm text-muted-foreground">
              <li>
                Cleaning fee: {stay.cleaningFeeCents > 0 ? `${formatCents(stay.cleaningFeeCents)} per stay` : "none"}
              </li>
              <li>Taxes: {stay.taxPercent > 0 ? `${stay.taxPercent}% added at checkout` : "none"}</li>
            </ul>
            <p className="text-xs text-muted-foreground">
              Your total is the nightly rate times the number of nights, plus the cleaning fee
              {stay.taxPercent > 0 ? " and taxes" : ""}.
            </p>
            <hr />
            <ul className="grid gap-1 text-sm">
              <li className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" aria-hidden="true" />
                Up to {stay.maxGuests} {stay.maxGuests === 1 ? "guest" : "guests"}
              </li>
              <li>Check-in: {formatTime(stay.checkInTime)}</li>
              <li>Check-out: {formatTime(stay.checkOutTime)}</li>
            </ul>
            <StayBookingForm
              slug={stay.slug}
              nightlyRateCents={stay.nightlyRateCents}
              cleaningFeeCents={stay.cleaningFeeCents}
              taxPercent={stay.taxPercent}
              maxGuests={stay.maxGuests}
              unavailable={datesResult.ok ? datesResult.data : []}
              checkoutAction={createCheckout}
              cancellationText={policy ? describeCancellationPolicy(policy) : null}
            />
          </Card>
          <Link href="/stays" className={buttonVariants({ variant: "ghost", className: "mt-3 w-full" })}>
            Browse other stays
          </Link>
        </aside>
      </div>
    </div>
  );
}
