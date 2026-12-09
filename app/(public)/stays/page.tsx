import type { Metadata } from "next";
import { listStays } from "@/actions/public-stays";
import { PageHeader } from "@/components/layout/page-header";
import { StayCard } from "@/components/stays/stay-card";
import { FormErrorBanner } from "@/components/layout/form-kit";

export const metadata: Metadata = {
  title: "Browse stays",
  robots: { index: false, follow: false },
};

// Refresh every 5 minutes so signed photo URLs never expire in the cached page.
export const revalidate = 300;

export default async function StaysPage() {
  const result = await listStays();

  return (
    <div className="grid gap-6">
      <PageHeader title="Browse stays" description="Vacation rentals you can book directly." />
      {!result.ok ? (
        <FormErrorBanner message="We couldn't load the stays right now. Please try again in a moment." />
      ) : result.data.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center">
          <p className="font-medium">No stays are available right now.</p>
          <p className="mt-1 text-sm text-muted-foreground">Please check back soon.</p>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.data.map((stay) => (
            <StayCard key={stay.slug} stay={stay} />
          ))}
        </ul>
      )}
    </div>
  );
}
