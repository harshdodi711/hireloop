import type { Metadata } from "next";

import { Page, PageHeader } from "@/components/hl/page";
import { ActivityLog } from "@/features/quality/activity-log";

export const metadata: Metadata = { title: "Activity log" };

export default function ActivityLogRoute() {
  return (
    <Page>
      <PageHeader title="Activity log" description="Every step the AI took and every decision you made, newest first." />
      <ActivityLog />
    </Page>
  );
}
