import type { Metadata } from "next";
import { Suspense } from "react";

import { Compare } from "@/features/job/compare";

export const metadata: Metadata = { title: "Compare candidates" };

export default function CompareRoute() {
  return (
    <Suspense>
      <Compare />
    </Suspense>
  );
}
