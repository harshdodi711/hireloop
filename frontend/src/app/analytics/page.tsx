import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { Analytics } from "@/features/analytics/analytics";

export const metadata: Metadata = { title: "Insights" };

export default function AnalyticsPage() {
  return (
    <Page>
      <PageHeader
        title="Insights"
        description="Is the AI accurate, fair and safe, and what does it cost? Results of the evaluation suite and the spend per job."
      />
      <Analytics />
    </Page>
  );
}
