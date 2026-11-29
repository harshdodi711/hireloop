"use client";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

import { CandidatePanel } from "./candidate-panel";

/**
 * A slide-over for peeking at a candidate without leaving the page you are on (used while you
 * decide on the shortlist). Elsewhere, candidates open in the Candidates tab instead.
 */
export function CandidateDrawer({
  jobId,
  candidateId,
  onClose,
}: {
  jobId: string;
  candidateId: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={candidateId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <SheetTitle className="sr-only">Candidate details</SheetTitle>
        <SheetDescription className="sr-only">Score breakdown, resume evidence, GitHub and interview questions</SheetDescription>
        {candidateId && <CandidatePanel jobId={jobId} candidateId={candidateId} />}
      </SheetContent>
    </Sheet>
  );
}
