import { Plus } from "lucide-react";
import Link from "next/link";

import { Page, PageHeader } from "@/components/hl/page";
import { buttonVariants } from "@/components/ui/button";
import { JobsTable } from "@/features/jobs/jobs-table";

export default function JobsPage() {
  return (
    <Page>
      <PageHeader
        title="Jobs"
        description="Each job has its own rubric, candidates and approvals."
        actions={
          <Link href="/jobs/new" className={buttonVariants()}>
            <Plus data-icon="inline-start" />
            New job
          </Link>
        }
      />
      <JobsTable />
    </Page>
  );
}
