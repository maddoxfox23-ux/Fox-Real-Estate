import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function AdminRolesLoading() {
  return <ListPageSkeleton label="roles" rows={4} />;
}
