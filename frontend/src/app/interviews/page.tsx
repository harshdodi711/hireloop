import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { InterviewKits } from "@/features/interviews/kits";

export const metadata: Metadata = { title: "Interviews" };

export default function InterviewKitsRoute() {
  return (
    <Page>
      <PageHeader title="Interviews" description="Questions for each person you shortlisted, aimed at what their resume left open. Ask them yourself, or let the AI run a written interview." />
      <InterviewKits />
    </Page>
  );
}
