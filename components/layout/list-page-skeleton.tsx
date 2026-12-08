import { Skeleton } from "@/components/ui/skeleton";

type ListPageSkeletonProps = {
  label: string;
  rows?: number;
  /** Show a tab/filter strip between the header and the table (reports, bookings, expenses). */
  toolbar?: boolean;
};

/** Loading placeholder matching PageHeader + data table layout. */
export function ListPageSkeleton({ label, rows = 6, toolbar = false }: ListPageSkeletonProps) {
  return (
    <div className="grid gap-6" role="status" aria-busy="true" aria-label={`Loading ${label}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="grid gap-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      {toolbar ? <Skeleton className="h-9 w-full max-w-md" /> : null}
      <div className="overflow-hidden rounded-xl border bg-card">
        <Skeleton className="h-10 rounded-none" />
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-t px-4 py-3">
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="h-4 w-1/4" />
            <Skeleton className="hidden h-4 w-1/6 sm:block" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
