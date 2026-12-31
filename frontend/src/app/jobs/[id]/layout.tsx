import { Suspense } from "react";

import { JobSkeleton, JobWorkspace } from "@/features/job/workspace";

export default function JobLayout({ children }: LayoutProps<"/jobs/[id]">) {
  return (
    <Suspense fallback={<JobSkeleton />}>
      <JobWorkspace>{children}</JobWorkspace>
    </Suspense>
  );
}
