import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function EmptyState() {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <h2 className="text-lg font-semibold tracking-tight">No properties yet</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Add your first property to start tracking your portfolio value.
        </p>
        <Link href="/properties/new" className={buttonVariants()}>
          Add your first property
        </Link>
      </CardContent>
    </Card>
  );
}
