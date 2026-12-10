import { ListPageSkeleton } from "@/components/layout/list-page-skeleton";

export default function BillingLoading() {
  return <ListPageSkeleton label="billing" rows={3} />;
}
