import { Plus } from "lucide-react";
import Link from "next/link";

import { Page, PageHeader } from "@/components/hl/page";
import { buttonVariants } from "@/components/ui/button";
import { Dashboard } from "@/features/dashboard/dashboard";

export default function DashboardPage() {
  return (
    <Page>
      <PageHeader
        title="Dashboard"
        description="What needs your decision, and how your hiring is going."
        actions={
          <Link href="/jobs/new" className={buttonVariants()}>
            <Plus data-icon="inline-start" />
            New job
          </Link>
        }
      />
      <Dashboard />
    </Page>
  );
}
