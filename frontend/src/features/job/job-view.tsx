"use client";

import { Hand, History, Loader2, Play, RotateCcw } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { EmptyState, Page } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { Stepper } from "@/components/hl/stepper";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useJobEvents } from "@/lib/api/events";
import { useCandidates, useJob, usePipeline, useStartPipeline } from "@/lib/api/hooks";
import { deriveJourney, phaseFromStatus, type ActionKind } from "@/lib/journey";
import { cn } from "@/lib/utils";

import { ActivitySheet } from "./activity-sheet";
import { ApprovalCenter } from "./approvals/approval-center";
import { CandidateDrawer } from "./candidate-drawer";
import { CandidateNamesProvider } from "./candidate-names";
import { CandidatesView } from "./candidates-view";
import { Insights } from "./insights";
import { JobOverview } from "./overview";

// Activity is a drawer now, not a tab. Old links with ?tab=activity just open the default tab.
const TABS = ["overview", "candidates", "approvals", "costs"] as const;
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
  // null when the link has no tab: the page then opens on whatever needs the recruiter most.
  const explicitTab: Tab | null = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : null;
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
    explicitTab,
    candidateId,
    update,
    setTab: (t: Tab) => update({ tab: t }),
    select: (id: string) => update({ c: id }),
    closeDrawer: () => update({ c: null }),
  };
}

export function JobView({ jobId }: { jobId: string }) {
  const url = useUrlState();
  const [activityOpen, setActivityOpen] = useState(false);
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

  // Open on Approvals when the AI is waiting for a decision, otherwise on the overview.
  const tab: Tab = url.explicitTab ?? (journey.next.tone === "you" ? "approvals" : "overview");
  // From the approvals tab a candidate opens in a drawer; from anywhere else, in the Candidates tab.
  const openCandidate = (id: string) => url.update(tab === "approvals" ? { c: id } : { tab: "candidates", c: id });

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
        {/* One header card: who this job is, what is happening, and where it is in the process. */}
        <section className="surface mb-6 rounded-xl">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4 sm:p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{jobData.title}</h1>
                <JobStatusBadge status={status} />
              </div>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                {total === 0 ? "No resumes uploaded" : `${total} candidate${total === 1 ? "" : "s"} · ${scored} scored`}
                <span
                  className={cn("inline-flex items-center gap-1.5 text-xs", live ? "" : "text-warning")}
                  title={live ? "This page updates by itself" : "Reconnecting to live updates"}
                >
                  <span className={cn("size-1.5 rounded-full", live ? "bg-success" : "animate-pulse bg-warning")} aria-hidden />
                  {live ? "Live" : "Reconnecting"}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" onClick={() => setActivityOpen(true)}>
                <History data-icon="inline-start" />
                Activity
              </Button>
              {canStart && tab !== "overview" && (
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
            </div>
          </div>
          <div className="border-t px-4 pt-4 pb-3 sm:px-8">
            <Stepper steps={journey.steps} />
          </div>
        </section>

        {journey.next.tone === "you" && tab !== "overview" && tab !== "approvals" && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5">
            <p className="flex items-center gap-2 text-sm font-medium text-warning">
              <Hand className="size-4" aria-hidden />
              {journey.next.title}: the AI is waiting for your decision.
            </p>
            <Button size="sm" variant="outline" onClick={() => url.setTab("approvals")}>
              Go to approvals
            </Button>
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => url.setTab(v as Tab)}>
          <TabsList variant="line" className="mb-5 h-9 w-full justify-start overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              ["overview", "Overview"],
              ["candidates", "Candidates"],
              ["approvals", "Approvals"],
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
              onOpen={openCandidate}
              onSeeActivity={() => setActivityOpen(true)}
            />
          </TabsContent>
          <TabsContent value="candidates">
            <CandidatesView jobId={jobId} snapshot={snapshot} selectedId={url.candidateId} onSelect={url.select} />
          </TabsContent>
          <TabsContent value="approvals">
            <ApprovalCenter jobId={jobId} onOpenCandidate={openCandidate} />
          </TabsContent>
          <TabsContent value="costs">
            <Insights jobId={jobId} />
          </TabsContent>
        </Tabs>

        <ActivitySheet
          open={activityOpen}
          onOpenChange={setActivityOpen}
          items={snapshot?.activity ?? []}
          onOpenCandidate={openCandidate}
        />

        <CandidateDrawer
          jobId={jobId}
          candidateId={tab === "approvals" ? url.candidateId : null}
          onClose={url.closeDrawer}
        />
      </Page>
    </CandidateNamesProvider>
  );
}
