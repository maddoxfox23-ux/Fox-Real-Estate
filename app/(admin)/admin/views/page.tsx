import type { Metadata } from "next";
import Link from "next/link";
import { listRoles } from "@/actions/admin";
import { getBillingOverview } from "@/actions/billing";
import { listCustomFieldDefs } from "@/actions/custom-fields";
import {
  deleteView,
  getFormLayoutFor,
  getNavSettings,
  listAllViews,
  resetFormLayout,
  resetNavSettings,
  saveFormLayout,
  saveNavSettings,
  saveView,
} from "@/actions/views";
import { ReadOnlyNotice } from "@/components/admin/admin-shared";
import { FormLayoutEditor } from "@/components/admin/form-layout-editor";
import { ListViewsManager } from "@/components/admin/list-views-manager";
import { MenuEditor } from "@/components/admin/menu-editor";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { PageHeader } from "@/components/layout/page-header";
import { orderNavItems } from "@/components/nav/nav-order";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import { cn } from "@/lib/utils";
import { planHasFeature } from "@/lib/validations/billing";
import type { CustomEntity } from "@/lib/validations/custom-fields-types";
import { FORM_FIELDS, LIST_COLUMNS } from "@/lib/validations/view-catalog";
import type { ListEntity } from "@/lib/validations/view-types";

export const metadata: Metadata = { title: "Views & forms" };

const TABS = [
  { value: "views", label: "List views" },
  { value: "forms", label: "Form layouts" },
  { value: "menu", label: "Menu" },
] as const;

const LIST_TYPES: Array<{ value: ListEntity; label: string }> = [
  { value: "tenants", label: "Tenants" },
  { value: "leases", label: "Leases" },
  { value: "bookings", label: "Bookings" },
  { value: "expenses", label: "Expenses" },
];

const FORM_TYPES: Array<{ value: CustomEntity; label: string }> = [
  { value: "properties", label: "Properties" },
  ...LIST_TYPES,
];

function Pills({
  label,
  options,
  active,
}: {
  label: string;
  options: Array<{ value: string; label: string; href: string }>;
  active: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}:</span>
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => (
          <li key={option.value}>
            <Link
              href={option.href}
              aria-current={option.value === active ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-lg border bg-background px-3 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                option.value === active &&
                  "border-primary bg-accent font-medium text-accent-foreground underline underline-offset-4",
              )}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

async function ViewsTab({ type, canUpdate }: { type?: string; canUpdate: boolean }) {
  const entity = LIST_TYPES.find((t) => t.value === type) ?? LIST_TYPES[0];
  const [views, defs, roles] = await Promise.all([
    listAllViews(entity.value),
    listCustomFieldDefs(entity.value),
    listRoles(),
  ]);

  return (
    <>
      <Pills
        label="Record type"
        active={entity.value}
        options={LIST_TYPES.map((t) => ({ ...t, href: `/admin/views?tab=views&type=${t.value}` }))}
      />
      <p className="text-sm text-muted-foreground">
        A view chooses which columns a list shows, in what order and how it is sorted. The default view
        opens automatically; people can always switch back to Standard. A default for a role wins over a
        default for everyone.
      </p>
      {!views.ok || !defs.ok || !roles.ok ? (
        <ErrorCard
          title="We couldn't load the views"
          message={!views.ok ? views.error : !defs.ok ? defs.error : !roles.ok ? roles.error : ""}
        />
      ) : (
        <ListViewsManager
          key={entity.value}
          entity={entity.value}
          views={views.data}
          columns={[
            ...LIST_COLUMNS[entity.value],
            ...defs.data
              .filter((d) => d.visible && !d.archived)
              .map((d) => ({
                key: `custom.${d.key}`,
                label: d.label,
                sortable: true,
                alwaysVisible: false,
              })),
          ]}
          roles={roles.data.map((r) => ({ id: r.id, name: r.name }))}
          canUpdate={canUpdate}
          saveAction={saveView}
          deleteAction={deleteView}
        />
      )}
    </>
  );
}

async function FormsTab({
  type,
  role,
  canUpdate,
}: {
  type?: string;
  role?: string;
  canUpdate: boolean;
}) {
  const entity = FORM_TYPES.find((t) => t.value === type) ?? FORM_TYPES[0];
  const roles = await listRoles();
  if (!roles.ok) return <ErrorCard title="We couldn't load the roles" message={roles.error} />;
  const roleId = roles.data.find((r) => r.id === role)?.id ?? null;
  const [layout, defs, billing] = await Promise.all([
    getFormLayoutFor(entity.value, roleId),
    listCustomFieldDefs(entity.value),
    getBillingOverview(),
  ]);
  // Unknown plan counts as locked.
  const planLocked = !(billing.ok && planHasFeature(billing.data.plan, "formLayouts"));
  const href = (t: string, r: string) => `/admin/views?tab=forms&type=${t}&role=${r}`;

  return (
    <>
      {planLocked ? (
        <UpgradeCard
          title="Form layouts"
          message="Changing form layouts needs the Portfolio plan. A layout you already saved keeps applying, and you can still reset it to standard."
        />
      ) : null}
      <Pills
        label="Record type"
        active={entity.value}
        options={FORM_TYPES.map((t) => ({ ...t, href: href(t.value, roleId ?? "everyone") }))}
      />
      <Pills
        label="Applies to"
        active={roleId ?? "everyone"}
        options={[
          { value: "everyone", label: "Everyone", href: href(entity.value, "everyone") },
          ...roles.data.map((r) => ({ value: r.id, label: r.name, href: href(entity.value, r.id) })),
        ]}
      />
      <p className="text-sm text-muted-foreground">
        A role with its own layout uses only that layout. Roles without one follow Everyone. Required
        fields can never be hidden. Hiding a field keeps whatever is already saved in it.
      </p>
      {!layout.ok || !defs.ok ? (
        <ErrorCard
          title="We couldn't load this form layout"
          message={!layout.ok ? layout.error : !defs.ok ? defs.error : ""}
        />
      ) : planLocked && !layout.data ? (
        <p className="text-sm text-muted-foreground">No saved layout for this choice.</p>
      ) : (
        <FormLayoutEditor
          key={`${entity.value}-${roleId ?? "everyone"}`}
          entity={entity.value}
          roleId={roleId}
          layout={layout.data}
          standardFields={[...FORM_FIELDS[entity.value]]}
          customFields={defs.data
            .filter((d) => !d.archived)
            .map((d) => ({
              key: `custom.${d.key}`,
              label: d.visible ? d.label : `${d.label} (switched off in Custom fields)`,
              required: d.required,
            }))}
          canUpdate={canUpdate}
          planLocked={planLocked}
          saveAction={saveFormLayout}
          resetAction={resetFormLayout}
        />
      )}
    </>
  );
}

async function MenuTab({ canUpdate }: { canUpdate: boolean }) {
  const settings = await getNavSettings();
  const stored = settings.ok ? settings.data : null;

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Change the order and names of the left menu for everyone in this account. Dashboard and Account
        always stay. The Admin link is not affected.
      </p>
      <MenuEditor
        initial={orderNavItems(stored)}
        customised={stored !== null}
        canUpdate={canUpdate}
        saveAction={saveNavSettings}
        resetAction={resetNavSettings}
      />
    </>
  );
}

export default async function AdminViewsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[]; type?: string | string[]; role?: string | string[] }>;
}) {
  const access = await requireAdmin();
  const params = await searchParams;
  const first = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : undefined;
  const tab = TABS.find((t) => t.value === params.tab)?.value ?? "views";

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Views & forms"
        description="Tidy up lists, forms and the menu to suit how you work."
      />

      {!access.canUpdate ? <ReadOnlyNotice /> : null}

      <p role="note" className="rounded-lg border bg-card px-3 py-2 text-sm">
        <span className="font-medium">Hiding is not security.</span> It only tidies the screen. To control
        what people can see or change, use Roles &amp; permissions.
      </p>

      <nav aria-label="Section">
        <ul className="flex gap-1 overflow-x-auto border-b">
          {TABS.map((t) => (
            <li key={t.value} className="shrink-0">
              <Link
                href={`/admin/views?tab=${t.value}`}
                aria-current={t.value === tab ? "page" : undefined}
                className={cn(
                  "block border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  t.value === tab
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

      {tab === "views" ? (
        <ViewsTab type={first(params.type)} canUpdate={access.canUpdate} />
      ) : tab === "forms" ? (
        <FormsTab type={first(params.type)} role={first(params.role)} canUpdate={access.canUpdate} />
      ) : (
        <MenuTab canUpdate={access.canUpdate} />
      )}
    </div>
  );
}
