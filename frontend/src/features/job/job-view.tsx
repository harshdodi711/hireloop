"use client";

import { ArrowLeft, Hand, Loader2, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { EmptyState, Page, PageHeader } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useJobEvents } from "@/lib/api/events";
import { useCandidates, useJob, usePipeline, useStartPipeline } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { ApprovalCenter } from "./approvals/approval-center";
import { Board } from "./board";
import { CandidateDrawer } from "./candidate-drawer";
import { CandidateNamesProvider } from "./candidate-names";
import { Workflow } from "./workflow";

const TABS = ["board", "workflow", "approvals"] as const;
type Tab = (typeof TABS)[number];

export function JobSkeleton() {
  return (
    <Page>
      <Skeleton className="mb-2 h-4 w-16" />
      <Skeleton className="mb-6 h-7 w-72" />
      <Skeleton className="mb-4 h-8 w-64" />
      <div className="grid grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-64" />
        ))}
      </div>
    </Page>
  );
}

/** Tab and open candidate live in the URL, so a link shows exactly what you were looking at. */
function useUrlState() {
  const pathname = usePathname();
  const params = useSearchParams();

  const rawTab = params.get("tab");
  const tab: Tab = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : "board";
  const candidateId = params.get("c");

  // history.replaceState is picked up by useSearchParams, so switching is instant and does not
  // ask the server to render the page again.
  const update = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(changes).forEach(([k, v]) => (v === null ? next.delete(k) : next.set(k, v)));
      const qs = next.toString();
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [params, pathname],
  );

  return {
    tab,
    candidateId,
    setTab: (t: Tab) => update({ tab: t === "board" ? null : t }),
    openCandidate: (id: string) => update({ c: id }),
    closeCandidate: () => update({ c: null }),
  };
}

export function JobView({ jobId }: { jobId: string }) {
  const { tab, candidateId, setTab, openCandidate, closeCandidate } = useUrlState();
  const job = useJob(jobId);
  const candidates = useCandidates(jobId);
  const pipeline = usePipeline(jobId);
  const start = useStartPipeline(jobId);
  const { snapshot, live } = useJobEvents(jobId);

  if (job.error) {
    return (
      <Page>
        <EmptyState title="Job not found" description={job.error.message} />
      </Page>
    );
  }
  const jobData = job.data;
  const candidateList = candidates.data;
  if (!jobData || !candidateList) return <JobSkeleton />;

  const status = snapshot?.status ?? pipeline.data?.status ?? jobData.status;
  const pendingKind = snapshot?.pending_kind ?? pipeline.data?.pending_approval?.kind ?? null;
  const total = candidateList.length;
  const canStart = (status === "draft" || status === "failed") && total > 0;
  const starting = start.isPending;

  return (
    <CandidateNamesProvider candidates={candidateList}>
      <Page>
        <PageHeader
          eyebrow={
            <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
              <ArrowLeft className="size-3" aria-hidden /> Jobs
            </Link>
          }
          title={
            <span className="flex items-center gap-3">
              {jobData.title}
              <JobStatusBadge status={status} />
            </span>
          }
          description={
            total === 0
              ? "No resumes uploaded."
              : `${total} candidate${total === 1 ? "" : "s"} · ${snapshot?.candidates_scored ?? pipeline.data?.candidates_scored ?? 0} scored`
          }
          actions={
            <>
              <span
                className={cn("flex items-center gap-1.5 text-xs", live ? "text-muted-foreground" : "text-warning")}
                title={live ? "Updates arrive live" : "Reconnecting to live updates"}
              >
                <span className={cn("size-1.5 rounded-full", live ? "bg-success" : "animate-pulse bg-warning")} aria-hidden />
                {live ? "Live" : "Reconnecting"}
              </span>
              {canStart && (
                <Button onClick={() => start.mutate()} disabled={starting}>
                  {starting ? (
                    <Loader2 className="animate-spin" data-icon="inline-start" />
                  ) : status === "failed" ? (
                    <RotateCcw data-icon="inline-start" />
                  ) : (
                    <Play data-icon="inline-start" />
                  )}
                  {status === "failed" ? "Retry" : "Start screening"}
                </Button>
              )}
            </>
          }
        />

        {pendingKind && tab !== "approvals" && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-2.5">
            <p className="flex items-center gap-2 text-sm font-medium text-warning">
              <Hand className="size-4" aria-hidden />
              {pendingKind === "rubric" && "The rubric is ready for your review."}
              {pendingKind === "shortlist" && "The shortlist is ready for your decision."}
              {pendingKind === "outreach" && "Interview emails are drafted. Nothing is sent until you approve."}
            </p>
            <Button size="sm" variant="outline" onClick={() => setTab("approvals")}>
              Review
            </Button>
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList variant="line" className="mb-4 h-9 w-full justify-start border-b">
            <TabsTrigger value="board" className="flex-none px-3">
              Board
            </TabsTrigger>
            <TabsTrigger value="workflow" className="flex-none px-3">
              Workflow
            </TabsTrigger>
            <TabsTrigger value="approvals" className="flex-none px-3">
              Approvals
              {pendingKind && <span className="ml-1.5 size-1.5 rounded-full bg-warning" aria-label="needs attention" />}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="board">
            <Board jobId={jobId} snapshot={snapshot} onOpen={openCandidate} />
          </TabsContent>
          <TabsContent value="workflow">
            <Workflow snapshot={snapshot} onReview={() => setTab("approvals")} onOpen={openCandidate} />
          </TabsContent>
          <TabsContent value="approvals">
            <ApprovalCenter jobId={jobId} onOpenCandidate={openCandidate} />
          </TabsContent>
        </Tabs>

        <CandidateDrawer jobId={jobId} candidateId={candidateId} onClose={closeCandidate} />
      </Page>
    </CandidateNamesProvider>
  );
}
