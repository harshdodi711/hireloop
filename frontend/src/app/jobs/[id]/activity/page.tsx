import type { Metadata } from "next";

import { ActivityPage } from "@/features/job/pages";

export const metadata: Metadata = { title: "Job activity" };

export default function ActivityPageRoute() {
  return <ActivityPage />;
}
