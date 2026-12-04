"use client";

import {
  ArrowRight,
  Eye,
  EyeOff,
  History,
  Loader2,
  Play,
  RotateCcw,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { EmptyState, Page } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { Stepper } from "@/components/hl/stepper";
import { NextStep } from "@/components/hl/next-step";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useJobEvents } from "@/lib/api/events";
import {
  useCandidates,
  useJob,
  useJobSettings,
  usePipeline,
  useStartPipeline,
} from "@/lib/api/hooks";
import { deriveJourney, phaseFromStatus, type ActionKind } from "@/lib/journey";
import { cn } from "@/lib/utils";

import { ActivitySheet } from "./activity-sheet";
import { ApprovalCenter } from "./approvals/approval-center";
import { CandidateNamesProvider } from "./candidate-names";
import { CandidatesView } from "./candidates-view";
import { Insights } from "./insights";
import { JobDetails } from "./job-details";
import { ResumeUpload } from "../jobs/resume-upload";

// Activity is a drawer and the old Overview is folded into the next-step card above the tabs.
// Old links with ?tab=activity or ?tab=overview just open Candidates.
const TABS = ["candidates", "approvals", "details", "costs"] as const;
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
  const explicitTab: Tab | null = TABS.includes(rawTab as Tab)
    ? (rawTab as Tab)
    : null;
  const candidateId = params.get("c");

  // history.replaceState is picked up by useSearchParams, so switching is instant and does not
  // ask the server to render the page again.
  const update = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      Object.entries(changes).forEach(([k, v]) =>
        v === null ? next.delete(k) : next.set(k, v),
      );
      const qs = next.toString();
      window.history.replaceState(
        null,
        "",
        qs ? `${pathname}?${qs}` : pathname,
      );
    },
    [params, pathname],
  );

  return {
    explicitTab,
    candidateId,
    update,
    setTab: (t: Tab) => update({ tab: t }),
    select: (id: string) => update({ c: id }),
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

  const status =
    snapshot?.status ?? pipeline.data?.status ?? jobData?.status ?? "draft";
  const pendingKind =
    snapshot?.pending_kind ??
    (pipeline.data?.pending_approval as { kind?: string } | null | undefined)
      ?.kind ??
    null;
  const total = candidateList?.length ?? 0;
  const scored =
    snapshot?.candidates_scored ?? pipeline.data?.candidates_scored ?? 0;
  const needsReview =
    snapshot?.candidates_needs_review ??
    pipeline.data?.candidates_needs_review ??
    0;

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

  const needsDecision = journey.next.tone === "you";
  // A job that is waiting on you opens on the decision itself; otherwise on its candidates.
  const tab: Tab = url.explicitTab ?? (needsDecision ? "approvals" : "candidates");
  // The banner only speaks when there is something to know or do. A finished job needs no banner.
  const showBanner =
    tab !== "approvals" &&
    (journey.next.tone === "you" ||
      journey.next.tone === "failed" ||
      journey.next.tone === "working" ||
      (journey.next.tone === "idle" && !!journey.next.action));
  const openCandidate = (id: string) => url.update({ tab: "candidates", c: id });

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
    <CandidateNamesProvider
      candidates={candidateList}
      blind={jobData.blind_names}
    >
      <Page>
        {/* One header card: who this job is, what is happening, and where it is in the process. */}
        <section className="surface mb-4 rounded-xl">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                  {jobData.title}
                </h1>
                <JobStatusBadge status={status} />
              </div>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                {total === 0
                  ? "No resumes uploaded"
                  : `${total} candidate${total === 1 ? "" : "s"} · ${scored} scored`}
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs",
                    live ? "" : "text-warning",
                  )}
                  title={
                    live
                      ? "This page updates by itself"
                      : "Reconnecting to live updates"
                  }
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      live ? "bg-success" : "animate-pulse bg-warning",
                    )}
                    aria-hidden
                  />
                  {live ? "Live" : "Reconnecting"}
                </span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <HideNames jobId={jobId} blind={jobData.blind_names} />
              <Button variant="outline" onClick={() => setActivityOpen(true)}>
                <History data-icon="inline-start" />
                Activity
              </Button>
              {canStart && !journey.next.action && (
                <Button
                  onClick={() => start.mutate()}
                  disabled={start.isPending}
                >
                  {start.isPending ? (
                    <Loader2
                      className="animate-spin"
                      data-icon="inline-start"
                    />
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
          <div className="border-t px-4 py-2.5">
            <Stepper steps={journey.steps} />
          </div>
        </section>

        {/* The one thing to do next. Hidden on Approvals, where the decision itself is on screen. */}
        {tab !== "approvals" && (showBanner || total === 0) && (
          <div className="mb-4 space-y-4">
            {showBanner && <NextStep
              tone={journey.next.tone}
              title={journey.next.title}
              body={journey.next.body}
              action={
                journey.next.action &&
                !(
                  tab === "candidates" &&
                  journey.next.action.kind === "candidates"
                ) && (
                  <Button
                    onClick={() => act(journey.next.action!.kind)}
                    disabled={start.isPending}
                    variant={
                      journey.next.tone === "you" ? "default" : "outline"
                    }
                  >
                    {journey.next.action.label}
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                )
              }
            />}
            {total === 0 && (
              <section className="surface rounded-xl p-5">
                <h2 className="text-sm font-semibold">Add resumes</h2>
                <p className="mb-4 text-xs text-muted-foreground">
                  Upload the batch; screening starts right after, against this
                  job&apos;s rubric.
                </p>
                <ResumeUpload jobId={jobId} />
              </section>
            )}
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => url.setTab(v as Tab)}>
          <TabsList
            variant="line"
            className="mb-4 h-9 w-full justify-start overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[
              ["candidates", "Candidates"],
              ...(needsDecision || tab === "approvals" ? [["approvals", "Decision"]] : []),
              ["details", "Job details"],
              ["costs", "AI usage"],
            ].map(([value, label]) => (
              <TabsTrigger key={value} value={value} className="flex-none px-3">
                {label}
                {value === "approvals" && needsDecision && (
                  <span
                    className="ml-1.5 size-1.5 rounded-full bg-warning"
                    aria-label="needs your decision"
                  />
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="candidates">
            <CandidatesView
              jobId={jobId}
              snapshot={snapshot}
              selectedId={url.candidateId}
              onSelect={url.select}
            />
          </TabsContent>
          <TabsContent value="approvals">
            <ApprovalCenter jobId={jobId} />
          </TabsContent>
          <TabsContent value="details">
            <JobDetails jobId={jobId} />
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
      </Page>
    </CandidateNamesProvider>
  );
}

/** This job's "hide names" setting. Saved on the job, so everyone sees the same view of it. */
function HideNames({ jobId, blind }: { jobId: string; blind: boolean }) {
  const save = useJobSettings(jobId);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-sm" />
        }
      >
        {blind ? (
          <EyeOff className="size-4 text-primary" aria-hidden />
        ) : (
          <Eye className="size-4 text-muted-foreground" aria-hidden />
        )}
        <span className="hidden font-medium sm:inline">Hide names</span>
        <Switch
          size="sm"
          checked={blind}
          onCheckedChange={(v) => save.mutate({ blind_names: v })}
          aria-label="Hide candidate names in this job"
        />
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        Show this job&apos;s candidates as Candidate 01, 02… The AI never sees
        names either way.
      </TooltipContent>
    </Tooltip>
  );
}
