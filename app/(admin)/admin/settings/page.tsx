import type { Metadata } from "next";
import {
  getSettingsOverview,
  listFeatureFlags,
  saveAdminAccountSettings,
  setFeatureFlag,
} from "@/actions/admin-settings";
import { getAccountBookingSettings } from "@/actions/booking-settings";
import { ReadOnlyNotice } from "@/components/admin/admin-shared";
import { AccountSettingsForm } from "@/components/admin/account-settings-form";
import { FeatureFlagsList } from "@/components/admin/feature-flags-list";
import { PropertySettingsTable, type PropertySettingsRow } from "@/components/admin/property-settings-table";
import { SettingsSection } from "@/components/admin/settings-section";
import { EmptyState } from "@/components/layout/data-table";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorCard } from "@/components/ui/error-card";
import { requireAdmin } from "@/lib/auth/require-admin";
import type { SettingsOverview } from "@/lib/validations/admin-settings-types";

export const metadata: Metadata = { title: "Settings hub" };

function toPropertyRows(overview: SettingsOverview): PropertySettingsRow[] {
  return overview.properties.map((property) => ({
    id: property.propertyId,
    name: property.name,
    status: !property.hasSettings
      ? "Using standard settings"
      : property.isPublished
        ? "Customised, published"
        : "Customised",
  }));
}
export default async function AdminSettingsPage() {
  const access = await requireAdmin();
  const [account, overview, flags] = await Promise.all([
    getAccountBookingSettings(),
    getSettingsOverview(),
    listFeatureFlags(),
  ]);
  const properties = overview.ok ? toPropertyRows(overview.data) : [];

  return (
    <div className="grid gap-8">
      <PageHeader
        title="Settings hub"
        description="Account-wide booking settings in one place. Every change here is recorded in the audit log."
      />

      {!access.canUpdate ? <ReadOnlyNotice /> : null}

      <SettingsSection
        id="defaults"
        title="Guest booking defaults"
        description="Notifications: choose who is emailed when a guest books. Data retention: choose how long guest names, emails and phone numbers are kept after check-out before they are erased. Amounts and dates are always kept for your reports."
        auditEntity="booking_settings"
      >
        {account.ok ? (
          <AccountSettingsForm
            settings={account.data}
            canUpdate={access.canUpdate}
            action={saveAdminAccountSettings}
          />
        ) : (
          <ErrorCard title="We couldn't load these settings" message={account.error} />
        )}
      </SettingsSection>

      <SettingsSection
        id="cancellation"
        title="Cancellation and refund rules"
        description="Each short-term rental has its own guest emails and cancellation policy. Use Edit to change a property's rules."
        auditEntity="property_booking_settings"
      >
        {!overview.ok ? (
          <ErrorCard title="We couldn't load your properties" message={overview.error} />
        ) : properties.length === 0 ? (
          <EmptyState
            title="No properties to show"
            description="Guest emails and cancellation rules apply to short-term rentals. Add one to set them up."
            actionHref="/properties"
            actionLabel="Go to properties"
          />
        ) : (
          <PropertySettingsTable rows={properties} />
        )}
      </SettingsSection>

      {!flags.ok ? (
        <ErrorCard title="We couldn't load the feature switches" message={flags.error} />
      ) : flags.data.length > 0 ? (
        <SettingsSection
          id="flags"
          title="Feature flags"
          description="Switches that turn optional features on or off for this account."
          auditEntity="feature_flags"
        >
          <FeatureFlagsList flags={flags.data} canUpdate={access.canUpdate} action={setFeatureFlag} />
        </SettingsSection>
      ) : null}
    </div>
  );
}
