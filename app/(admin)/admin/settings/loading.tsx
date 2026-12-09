import { Skeleton } from "@/components/ui/skeleton";

export default function AdminSettingsLoading() {
  return (
    <div className="grid gap-8" role="status" aria-busy="true" aria-label="Loading settings">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-64 max-w-2xl rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
    </div>
  );
}
