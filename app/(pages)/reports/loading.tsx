import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function ReportsLoading() {
  return <ListPageSkeleton label="reports" toolbar rows={4} />;
}
