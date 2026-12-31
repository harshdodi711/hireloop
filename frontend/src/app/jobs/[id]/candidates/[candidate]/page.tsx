import type { Metadata } from "next";
import { Suspense } from "react";

import { CandidatePage } from "@/features/job/candidate-view";

export const metadata: Metadata = { title: "Candidate" };

export default function CandidateRoute() {
  return (
    <Suspense>
      <CandidatePage />
    </Suspense>
  );
}
