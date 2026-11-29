"use client";

import { ArrowLeft, Hand, Loader2, Play, RotateCcw } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import { EmptyState, Page, PageHeader } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { Stepper } from "@/components/hl/stepper";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useJobEvents } from "@/lib/api/events";
import { useCandidates, useJob, usePipeline, useStartPipeline } from "@/lib/api/hooks";
import { deriveJourney, phaseFromStatus, type ActionKind } from "@/lib/journey";
import { cn } from "@/lib/utils";

import { ApprovalCenter } from "./approvals/approval-center";
import { CandidateDrawer } from "./candidate-drawer";
import { CandidateNamesProvider } from "./candidate-names";
import { CandidatesView } from "./candidates-view";
import { Insights } from "./insights";
import { JobOverview } from "./overview";
import { Workflow } from "./workflow";

const TABS = ["overview", "candidates", "approvals", "activity", "costs"] as const;
type Tab = (typeof TABS)[number];

export function JobSkeleton() {
  return (
    <Page>
      <Skeleton className="mb-2 h-4 w-16" />
      <Skeleton className="mb-6 h-8 w-72" />
      <Skeleton className="mb-6 h-14 w-full" />
      <Skeleton className="mb-4 h-8 w-80" />
      <Skeleton className="h-40 w-full" />
    </Page>
  );
}

/** Tab and open candidate live in the URL, so a link shows exactly what you were looking at. */
function useUrlState() {
  const pathname = usePathname();
  const params = useSearchParams();

  const rawTab = params.get("tab");
  const tab: Tab = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : "overview";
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
    setTab: (t: Tab) => update({ tab: t === "overview" ? null : t }),
    select: (id: string) => update({ c: id }),
    // From the approvals tab a candidate opens in a drawer; from anywhere else, in the Candidates tab.
    open: (id: string) => update(tab === "approvals" ? { c: id } : { tab: "candidates", c: id }),
    closeDrawer: () => update({ c: null }),
  };
}

export function JobView({ jobId }: { jobId: string }) {
  const url = useUrlState();
  const job = useJob(jobId);
  const candidates = useCandidates(jobId);
  const pipeline = usePipeline(jobId);
  const start = useStartPipeline(jobId);
  const { snapshot, live } = useJobEvents(jobId);

  const jobData = job.data;
  const candidateList = candidates.data;

  const status = snapshot?.status ?? pipeline.data?.status ?? jobData?.status ?? "draft";
  const pendingKind =
    snapshot?.pending_kind ?? (pipeline.data?.pending_approval as { kind?: string } | null | undefined)?.kind ?? null;
  const total = candidateList?.length ?? 0;
  const scored = snapshot?.candidates_scored ?? pipeline.data?.candidates_scored ?? 0;
  const needsReview = snapshot?.candidates_needs_review ?? pipeline.data?.candidates_needs_review ?? 0;

  const journey = useMemo(
    () =>
      deriveJourney({
        phase: snapshot?.phase ?? phaseFromStatus(status, pendingKind),
        status,
        total,
        scored,
        needsReview,
        milestones: snapshot?.milestones ?? {},
      }),
    [snapshot, status, pendingKind, total, scored, needsReview],
  );

  if (job.error) {
    return (
      <Page>
        <EmptyState title="Job not found" description={job.error.message} />
      </Page>
    );
  }
  if (!jobData || !candidateList) return <JobSkeleton />;

  const canStart = (status === "draft" || status === "failed") && total > 0;

  const act = (kind: ActionKind) => {
    if (kind === "start" || kind === "retry") start.mutate();
    else if (kind === "approvals") url.setTab("approvals");
    else url.setTab("candidates");
  };

  return (
    <CandidateNamesProvider candidates={candidateList}>
      <Page>
        <PageHeader
          eyebrow={
            <Link href="/jobs" className="inline-flex items-center gap-1 hover:text-foreground">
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
            total === 0 ? "No resumes uploaded." : `${total} candidate${total === 1 ? "" : "s"} · ${scored} scored`
          }
          actions={
            <>
              <span
                className={cn("flex items-center gap-1.5 text-xs", live ? "text-muted-foreground" : "text-warning")}
                title={live ? "This page updates by itself" : "Reconnecting to live updates"}
              >
                <span className={cn("size-1.5 rounded-full", live ? "bg-success" : "animate-pulse bg-warning")} aria-hidden />
                {live ? "Live" : "Reconnecting"}
              </span>
              {canStart && (
                <Button onClick={() => start.mutate()} disabled={start.isPending}>
                  {start.isPending ? (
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

        <div className="mb-6 rounded-lg border bg-card px-4 pt-4 pb-3 sm:px-8">
          <Stepper steps={journey.steps} />
        </div>

        {journey.next.tone === "you" && url.tab !== "overview" && url.tab !== "approvals" && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-2.5">
            <p className="flex items-center gap-2 text-sm font-medium text-warning">
              <Hand className="size-4" aria-hidden />
              {journey.next.title}: the AI is waiting for your decision.
            </p>
            <Button size="sm" variant="outline" onClick={() => url.setTab("approvals")}>
              Go to approvals
            </Button>
          </div>
        )}

        <Tabs value={url.tab} onValueChange={(v) => url.setTab(v as Tab)}>
          <TabsList variant="line" className="mb-5 h-9 w-full justify-start border-b">
            {[
              ["overview", "Overview"],
              ["candidates", "Candidates"],
              ["approvals", "Approvals"],
              ["activity", "Activity"],
              ["costs", "Costs"],
            ].map(([value, label]) => (
              <TabsTrigger key={value} value={value} className="flex-none px-3">
                {label}
                {value === "approvals" && journey.next.tone === "you" && (
                  <span className="ml-1.5 size-1.5 rounded-full bg-warning" aria-label="needs your decision" />
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="overview">
            <JobOverview
              jobId={jobId}
              next={journey.next}
              snapshot={snapshot}
              total={total}
              scored={scored}
              needsReview={needsReview}
              busy={start.isPending}
              onAction={act}
              onOpen={url.open}
              onSeeActivity={() => url.setTab("activity")}
            />
          </TabsContent>
          <TabsContent value="candidates">
            <CandidatesView jobId={jobId} snapshot={snapshot} selectedId={url.candidateId} onSelect={url.select} />
          </TabsContent>
          <TabsContent value="approvals">
            <ApprovalCenter jobId={jobId} onOpenCandidate={url.open} />
          </TabsContent>
          <TabsContent value="activity">
            <Workflow snapshot={snapshot} onReview={() => url.setTab("approvals")} onOpen={url.open} />
          </TabsContent>
          <TabsContent value="costs">
            <Insights jobId={jobId} />
          </TabsContent>
        </Tabs>

        <CandidateDrawer
          jobId={jobId}
          candidateId={url.tab === "approvals" ? url.candidateId : null}
          onClose={url.closeDrawer}
        />
      </Page>
    </CandidateNamesProvider>
  );
}
