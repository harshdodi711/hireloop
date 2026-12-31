import type { Metadata } from "next";

import { InterviewsPage } from "@/features/job/pages";

export const metadata: Metadata = { title: "Job interviews" };

export default function InterviewsPageRoute() {
  return <InterviewsPage />;
}
