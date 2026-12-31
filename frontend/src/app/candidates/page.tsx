import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { CandidatePool } from "@/features/candidates/pool";

export const metadata: Metadata = { title: "Candidates" };

export default function CandidatePoolRoute() {
  return (
    <Page>
      <PageHeader title="Candidates" description="Everyone who applied, across all jobs. Search by name or by what they are strong at." />
      <CandidatePool />
    </Page>
  );
}
