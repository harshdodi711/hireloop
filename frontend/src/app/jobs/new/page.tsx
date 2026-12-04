import type { Metadata } from "next";

import { IntakeWorkspace } from "@/features/intake/intake-workspace";

export const metadata: Metadata = { title: "New job" };

export default function NewJobPage() {
  return <IntakeWorkspace />;
}
