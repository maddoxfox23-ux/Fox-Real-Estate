import { Skeleton } from "@/components/ui/skeleton";

export default function AdminHealthLoading() {
  return (
    <div className="grid gap-6" role="status" aria-busy="true" aria-label="Loading system health">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-44 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
