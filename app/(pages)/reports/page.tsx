import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { listProperties } from "@/actions/properties";
import { getPortfolioReport, getPropertyPnl } from "@/actions/reports";
import { UpgradeCard } from "@/components/billing/upgrade-card";
import { PeriodPicker } from "@/components/reports/period-picker";
import { PortfolioReportView } from "@/components/reports/portfolio-report-view";
import { PropertyPnlView } from "@/components/reports/property-pnl-view";
import { ReportTabs } from "@/components/reports/report-tabs";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorCard } from "@/components/ui/error-card";
import { PageHeader } from "@/components/layout/page-header";
import { REPORTS_UPGRADE } from "@/lib/validations/billing";

const UUID_SHAPE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

type SearchParams = {
  tab?: string | string[];
  period?: string | string[];
  propertyId?: string | string[];
};

function first(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export const metadata: Metadata = { title: "Reports" };

function reportError(title: string, error: string) {
  return error === REPORTS_UPGRADE ? (
    <UpgradeCard title="Unlock profit reports" message={error} />
  ) : (
    <ErrorCard title={title} message={error} />
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const raw = await searchParams;
  const tab = first(raw.tab) === "pnl" ? "pnl" : "portfolio";
  const periodParam = first(raw.period);
  const propertyParam = first(raw.propertyId);

  let body: ReactNode;
  let picker: ReactNode = null;
  let activePropertyId: string | undefined;

  if (tab === "portfolio") {
    const report = await getPortfolioReport(periodParam);
    if (report.ok) {
      picker = <PeriodPicker key={report.data.period.value} tab="portfolio" period={report.data.period} />;
      body = <PortfolioReportView report={report.data} />;
    } else {
      body = reportError("We couldn't load the portfolio report", report.error);
    }
  } else {
    const properties = await listProperties();
    if (!properties.ok) {
      body = <ErrorCard title="We couldn't load your properties" message={properties.error} />;
    } else if (properties.data.length === 0) {
      body = (
        <Card>
          <CardHeader>
            <CardTitle>No properties yet</CardTitle>
            <CardDescription>Add a property to see its profit and loss.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/properties/new" className={buttonVariants({ variant: "outline" })}>
              Add a property
            </Link>
          </CardContent>
        </Card>
      );
    } else {
      const requested =
        propertyParam && UUID_SHAPE.test(propertyParam)
          ? properties.data.find((p) => p.id === propertyParam)
          : undefined;
      const chosen =
        requested ?? properties.data.find((p) => p.status !== "sold") ?? properties.data[0];
      activePropertyId = chosen.id;
      const pnl = await getPropertyPnl(chosen.id, periodParam);
      if (pnl.ok) {
        picker = (
          <PeriodPicker
            key={`${pnl.data.period.value}-${chosen.id}`}
            tab="pnl"
            propertyId={chosen.id}
            period={pnl.data.period}
          />
        );
        body = (
          <PropertyPnlView
            pnl={pnl.data}
            properties={properties.data.map((p) => ({ id: p.id, name: p.name }))}
          />
        );
      } else {
        body = reportError("We couldn't load the property report", pnl.error);
      }
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader title="Reports" description="Income and expenses by period, on a cash basis." />
      <div className="grid gap-4">
        <ReportTabs active={tab} period={periodParam} propertyId={activePropertyId} />
        {picker}
      </div>
      {body}
    </div>
  );
}
