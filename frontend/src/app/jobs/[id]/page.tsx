import { Suspense } from "react";

import { JobSkeleton, JobView } from "@/features/job/job-view";

export default function JobPage({ params }: PageProps<"/jobs/[id]">) {
  return (
    <Suspense fallback={<JobSkeleton />}>
      {params.then(({ id }) => (
        <JobView key={id} jobId={id} />
      ))}
    </Suspense>
  );
}
