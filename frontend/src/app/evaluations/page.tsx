import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { Evaluations } from "@/features/quality/evaluations";

export const metadata: Metadata = { title: "Evaluations" };

export default function EvaluationsRoute() {
  return (
    <Page>
      <PageHeader title="Evaluations" description="Is the AI accurate, fair and safe? Measured on test resumes with known answers, for the models you use now." />
      <Evaluations />
    </Page>
  );
}
