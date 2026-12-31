import type { Metadata } from "next";

import { UsagePage } from "@/features/job/pages";

export const metadata: Metadata = { title: "Job AI usage" };

export default function UsagePageRoute() {
  return <UsagePage />;
}
