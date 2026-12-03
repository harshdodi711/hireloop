import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { NewJobForm } from "@/features/jobs/new-job-form";

export const metadata: Metadata = { title: "New job" };

export default function NewJobPage() {
  return (
    <Page className="max-w-5xl">
      <PageHeader
        title="New job"
        description="Describe the role and add resumes. You will review the criteria before any candidate is scored."
      />
      <NewJobForm />
    </Page>
  );
}
