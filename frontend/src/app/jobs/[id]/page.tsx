import type { Metadata } from "next";

import { JobCandidates } from "@/features/job/candidates";

export const metadata: Metadata = { title: "Job" };

export default function JobRoute() {
  return <JobCandidates />;
}
