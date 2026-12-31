import type { Metadata } from "next";

import { JobInsights } from "@/features/job/insights";

export const metadata: Metadata = { title: "Job insights" };

export default function JobInsightsRoute() {
  return <JobInsights />;
}
