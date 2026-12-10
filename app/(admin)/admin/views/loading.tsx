import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function AdminViewsLoading() {
  return <ListPageSkeleton label="views and forms" rows={4} toolbar />;
}
