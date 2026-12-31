import type { Metadata } from "next";

import { CriteriaPage } from "@/features/job/pages";

export const metadata: Metadata = { title: "Criteria" };

export default function CriteriaPageRoute() {
  return <CriteriaPage />;
}
