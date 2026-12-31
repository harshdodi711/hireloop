import type { Metadata } from "next";
import { Suspense } from "react";

import { InterviewRoom } from "@/features/interview-room/room";

export const metadata: Metadata = {
  title: "Your interview",
  description: "A short written interview.",
  // The address is the key to this interview: keep it out of search engines and other sites' logs.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function InterviewRoute() {
  return (
    <Suspense>
      <InterviewRoom />
    </Suspense>
  );
}
