import type { Metadata } from "next";
import Link from "next/link";
import { getBillingOverview } from "@/actions/billing";
import {
  archiveCustomField,
  createCustomField,
  listCustomFieldDefs,
  reorderCustomFields,
  restoreCustomField,
  updateCustomField,
} from "@/actions/custom-fields";
import { ReadOnlyNotice } from "@/components/admin/admin-shared";
import { CustomFieldsManager } from "@/components/admin/custom-fields-manager";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import { planHasFeature } from "@/lib/validations/billing";
import type { CustomEntity } from "@/lib/validations/custom-fields-types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Custom fields" };

const TABS: Array<{ value: CustomEntity; label: string; one: string }> = [
  { value: "properties", label: "Properties", one: "property" },
  { value: "tenants", label: "Tenants", one: "tenant" },
  { value: "leases", label: "Leases", one: "lease" },
  { value: "bookings", label: "Bookings", one: "booking" },
  { value: "expenses", label: "Expenses", one: "expense" },
];

export default async function AdminFieldsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>;
}) {
  const access = await requireAdmin();
  const { type } = await searchParams;
  const tab = TABS.find((t) => t.value === type) ?? TABS[0];
  const [defs, billing] = await Promise.all([
    listCustomFieldDefs(tab.value, true),
    getBillingOverview(),
  ]);
  // Unknown plan counts as locked.
  const planLocked = !(billing.ok && planHasFeature(billing.data.plan, "customFields"));

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Custom fields"
        description="Add your own boxes to your records, for example a parking space number on properties. They appear on the add and edit forms."
      />

      {!access.canUpdate ? <ReadOnlyNotice /> : null}

      {planLocked ? (
        <UpgradeCard
          title="Custom fields"
          message="Adding and editing custom fields needs the Portfolio plan. Fields you already have keep working on your forms, and you can still archive them."
        />
      ) : null}

      <nav aria-label="Record type">
        <ul className="flex gap-1 overflow-x-auto border-b">
          {TABS.map((t) => (
            <li key={t.value} className="shrink-0">
              <Link
                href={`/admin/fields?type=${t.value}`}
                aria-current={t.value === tab.value ? "page" : undefined}
                className={cn(
                  "block border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  t.value === tab.value
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {planLocked ? null : (
        <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
          <li>Required fields must be filled in when someone adds a new record. Older records are not affected.</li>
          <li>Hidden fields do not appear on screens, but their values are kept. Hiding is not a security lock.</li>
          <li>Read-only fields can only be changed by an account admin.</li>
          <li>Fields are never deleted. Archive one to retire it; you can restore it later.</li>
          <li>Do not store passwords, door codes or other secrets here.</li>
        </ul>
      )}

      {tab.value === "bookings" && !planLocked ? (
        <p role="note" className="rounded-lg border border-destructive/30 bg-card px-3 py-2 text-sm">
          <span className="font-medium">Do not store guest personal data in booking fields.</span> The
          automatic guest-data cleanup does not erase what is typed into custom fields.
        </p>
      ) : null}

      {!defs.ok ? (
        <ErrorCard title="We couldn't load the custom fields" message={defs.error} />
      ) : planLocked && defs.data.length === 0 ? null : (
        <CustomFieldsManager
          key={tab.value}
          entity={tab.value}
          recordName={tab.one}
          defs={defs.data}
          canUpdate={access.canUpdate}
          planLocked={planLocked}
          createAction={createCustomField}
          updateAction={updateCustomField}
          archiveAction={archiveCustomField}
          restoreAction={restoreCustomField}
          reorderAction={reorderCustomFields}
        />
      )}
    </div>
  );
}
