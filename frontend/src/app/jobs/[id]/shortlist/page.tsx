import type { Metadata } from "next";

import { ShortlistPage } from "@/features/job/pages";

export const metadata: Metadata = { title: "Shortlist" };

export default function ShortlistRoute() {
  return <ShortlistPage />;
}
