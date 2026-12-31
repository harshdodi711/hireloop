import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { UsageAndCost } from "@/features/quality/usage";

export const metadata: Metadata = { title: "Usage and cost" };

export default function UsageAndCostRoute() {
  return (
    <Page>
      <PageHeader title="Usage and cost" description="How much the AI worked, and what that costs." />
      <UsageAndCost />
    </Page>
  );
}
