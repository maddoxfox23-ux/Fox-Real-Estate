import { Skeleton } from "@/components/ui/skeleton";

const STAT_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-4";

function StatRowSkeleton() {
  return (
    <div className="grid gap-3">
      <Skeleton className="h-6 w-40" />
      <div className={STAT_GRID}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export default function DashboardLoading() {
  return (
    <div className="grid gap-8" aria-busy="true" aria-label="Loading dashboard">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-8 w-28" />
      </div>
      <StatRowSkeleton />
      <StatRowSkeleton />
      <StatRowSkeleton />
      <div className="grid gap-3">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-6 w-32" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
