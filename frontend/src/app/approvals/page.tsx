import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { WaitingList } from "@/features/approvals/waiting-list";

export const metadata: Metadata = { title: "Approvals" };

export default function ApprovalsPage() {
  return (
    <Page className="max-w-4xl">
      <PageHeader
        title="Approvals"
        description="The AI never decides on its own. These are the decisions waiting for you, across all jobs: criteria, shortlists and interview emails."
      />
      <WaitingList />
    </Page>
  );
}
