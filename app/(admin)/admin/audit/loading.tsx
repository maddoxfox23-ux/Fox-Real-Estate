import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function AdminAuditLoading() {
  return <ListPageSkeleton label="audit log" toolbar rows={8} />;
}
