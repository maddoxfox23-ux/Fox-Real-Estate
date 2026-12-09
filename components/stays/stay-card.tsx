import Link from "next/link";
import { ImageOff, Users } from "lucide-react";
import { formatCents } from "@/lib/format";

export type StaySummary = {
  slug: string;
  title: string;
  city: string;
  state: string;
  nightlyRateCents: number;
  cleaningFeeCents: number;
  taxPercent: number;
  maxGuests: number;
  coverPhotoUrl: string | null;
  coverPhotoAlt: string | null;
};

export function StayCard({ stay }: { stay: StaySummary }) {
  return (
    <li>
      <Link
        href={`/stays/${stay.slug}`}
        className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-sm outline-none transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="relative aspect-[4/3] w-full bg-muted">
          {stay.coverPhotoUrl ? (
            // Signed storage URLs: plain img avoids next/image remotePatterns config.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={stay.coverPhotoUrl}
              alt={stay.coverPhotoAlt ?? `Photo of ${stay.title}`}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm text-muted-foreground">
              <ImageOff className="size-6" aria-hidden="true" />
              No photo yet
            </div>
          )}
        </div>
        <div className="grid flex-1 content-start gap-1 p-4">
          <h2 className="text-base font-semibold tracking-tight break-words group-hover:underline">{stay.title}</h2>
          <p className="text-sm text-muted-foreground">
            {stay.city}, {stay.state}
          </p>
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">From </span>
            <span className="text-lg font-semibold tabular-nums">{formatCents(stay.nightlyRateCents)}</span>
            <span className="text-muted-foreground"> / night</span>
          </p>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Users className="size-4" aria-hidden="true" />
            Up to {stay.maxGuests} {stay.maxGuests === 1 ? "guest" : "guests"}
          </p>
        </div>
      </Link>
    </li>
  );
}
