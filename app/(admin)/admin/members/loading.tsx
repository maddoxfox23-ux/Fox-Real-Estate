import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function AdminMembersLoading() {
  return <ListPageSkeleton label="members" rows={4} />;
}
