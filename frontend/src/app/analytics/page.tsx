import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { Analytics } from "@/features/analytics/analytics";

export const metadata: Metadata = { title: "Analytics" };

export default function AnalyticsPage() {
  return (
    <Page>
      <PageHeader
        title="Analytics"
        description="What the AI costs, and how well it behaves on test resumes (accuracy, fairness, resistance to tricks)."
      />
      <Analytics />
    </Page>
  );
}
