import type { Metadata } from "next";
import { Plus } from "lucide-react";
import Link from "next/link";

import { Page, PageHeader } from "@/components/hl/page";
import { buttonVariants } from "@/components/ui/button";
import { JobsTable } from "@/features/jobs/jobs-table";

export const metadata: Metadata = { title: "Jobs" };

export default function JobsPage() {
  return (
    <Page>
      <PageHeader
        title="Jobs"
        description="Every role you are hiring for, and how far its candidates are."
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
