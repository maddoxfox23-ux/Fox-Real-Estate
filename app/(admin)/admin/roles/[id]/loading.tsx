import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function AdminRoleLoading() {
  return <ListPageSkeleton label="role" rows={8} />;
}
