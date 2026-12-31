"use client";

import { Activity, ArrowRight, ChartNoAxesColumn, EyeOff, FilePlus2, Gauge, Loader2, MoreHorizontal, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { BACK, FORWARD } from "@/components/hl/motion";
import { NextStep } from "@/components/hl/next-step";
import { EmptyState } from "@/components/hl/page";
import { JobStatusBadge } from "@/components/hl/status-badge";
import { Stepper } from "@/components/hl/stepper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ResumeUpload, type AfterUpload } from "@/features/jobs/resume-upload";
import type { Candidate, CandidateStage, Job, JobStatus } from "@/lib/api/client";
import { useJobEvents } from "@/lib/api/events";
import { useCandidates, useDeleteJob, useJob, useJobSettings, useNextRound, usePipeline, useStartPipeline } from "@/lib/api/hooks";
import type { Phase } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { deriveJourney, phaseFromStatus, type ActionKind } from "@/lib/journey";
import { cn } from "@/lib/utils";

import { CandidateNamesProvider } from "./candidate-names";

interface WorkspaceState {
  jobId: string;
  job: Job;
  candidates: Candidate[];
  status: JobStatus;
  scored: number;
  /** Scored people who are not on a shortlist yet, so you can still choose them. */
  undecided: number;
  /** The live stage arrives a moment before the list refetches. */
  stageOf: (c: { id: string; stage: CandidateStage }) => CandidateStage;
}

const Ctx = createContext<WorkspaceState | null>(null);

export function useWorkspace(): WorkspaceState {
  const value = useContext(Ctx);
  if (!value) throw new Error("useWorkspace must be used inside a job page");
  return value;
}

/** The four pages people need. */
const TABS = [
  { slug: "", label: "Candidates" },
  { slug: "shortlist", label: "Shortlist" },
  { slug: "interviews", label: "Interviews" },
  { slug: "criteria", label: "Criteria" },
];
/** Now and then: under the menu, and shown as a tab only while you are on one. */
const MORE = [
  { slug: "insights", label: "Insights", icon: ChartNoAxesColumn },
  { slug: "activity", label: "Activity", icon: Activity },
  { slug: "usage", label: "AI usage", icon: Gauge },
];
const COMPARE = { slug: "compare", label: "Compare" };

/** The page each step is done on. "start" and "retry" act right away instead. */
const PAGE_FOR: Partial<Record<ActionKind, string>> = { criteria: "criteria", shortlist: "shortlist", interviews: "interviews" };

export function JobSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-8" aria-busy>
      <Skeleton className="mb-3 h-9 w-80 max-w-full" />
      <Skeleton className="mb-6 h-5 w-full" />
      <Skeleton className="mb-6 h-9 w-full" />
      <Skeleton className="h-80 w-full" />
    </div>
  );
}

/**
 * Everything the pages of one job share: its data, the live updates, the header and the sub-pages.
 * The id is read in the browser, not from the server's `params`, so opening a job never waits for
 * a round trip and the score you clicked can travel to the new page.
 */
export function JobWorkspace({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return (
    <Workspace key={id} jobId={id}>
      {children}
    </Workspace>
  );
}

function Workspace({ jobId, children }: { jobId: string; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const job = useJob(jobId);
  const candidates = useCandidates(jobId);
  const pipeline = usePipeline(jobId);
  const start = useStartPipeline(jobId);
  const nextRound = useNextRound(jobId);
  const { snapshot, live } = useJobEvents(jobId);

  const status = snapshot?.status ?? pipeline.data?.status ?? job.data?.status ?? "draft";
  const pendingKind =
    snapshot?.pending_kind ?? (pipeline.data?.pending_approval as { kind?: string } | null | undefined)?.kind ?? null;
  const total = candidates.data?.length ?? 0;
  const scored = snapshot?.candidates_scored ?? pipeline.data?.candidates_scored ?? 0;
  const needsReview = snapshot?.candidates_needs_review ?? pipeline.data?.candidates_needs_review ?? 0;

  const newcomers = snapshot?.candidates_new ?? pipeline.data?.candidates_new ?? 0;
  const undecided = snapshot?.candidates_undecided ?? pipeline.data?.candidates_undecided ?? 0;
  const phase = snapshot?.phase ?? phaseFromStatus(status, pendingKind);
  // The first run is over, so anyone new needs a round of their own.
  const roundReady = phase === "done" || phase === "shortlist_approval";

  const journey = useMemo(
    () =>
      deriveJourney({
        phase,
        status,
        total,
        scored,
        needsReview,
        milestones: snapshot?.milestones ?? {},
      }),
    [snapshot, phase, status, total, scored, needsReview],
  );

  if (job.error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-8">
        <EmptyState
          title="Job not found"
          description={job.error.message}
          action={
            <Link href="/jobs" transitionTypes={BACK} className="text-sm font-medium text-primary hover:underline">
              Back to jobs
            </Link>
          }
        />
      </div>
    );
  }
  if (!job.data || !candidates.data) return <JobSkeleton />;

  const base = `/jobs/${jobId}`;
  const [, , , slug = "", detail] = path.split("/");
  const { next } = journey;
  const target = next.action && PAGE_FOR[next.action.kind];
  const lateScoring = roundReady && newcomers > 0;

  const value: WorkspaceState = {
    jobId,
    job: job.data,
    candidates: candidates.data,
    status,
    scored,
    undecided,
    stageOf: (c) => snapshot?.stages[c.id] ?? c.stage,
  };

  // One candidate's page is about that person: the breadcrumb is enough of the job.
  const personal = slug === "candidates" && !!detail;
  const extra = [...MORE, COMPARE].find((t) => t.slug === slug);
  const tabs = extra ? [...TABS, extra] : TABS;
  const activeIndex = tabs.findIndex((t) => t.slug === slug);
  // Say what is next, unless this is the page it is done on or there is nothing to say.
  const banner =
    (!target || target !== slug) && (next.tone !== "idle" || !!next.action) && (next.tone !== "done" || (slug === "" && !lateScoring));

  return (
    <Ctx.Provider value={value}>
      <CandidateNamesProvider candidates={candidates.data} blind={job.data.blind_names}>
        {!personal && (
          <div className="border-b bg-card" data-print="hide">
            <div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-8">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <h1 className="font-heading text-3xl font-semibold tracking-tight">{job.data.title}</h1>
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <JobStatusBadge status={status} />
                    <span className="tabular-nums">
                      {total === 0 ? "No resumes yet" : scored === total ? plural(total, "candidate") : `${scored} of ${total} candidates scored`}
                    </span>
                    {!live && (
                      <span className="inline-flex items-center gap-1.5 text-warning">
                        <span className="size-1.5 animate-pulse rounded-full bg-warning" aria-hidden />
                        Reconnecting
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {total > 0 && <AddResumes jobId={jobId} phase={phase} />}
                  <JobMenu jobId={jobId} title={job.data.title} total={total} blind={job.data.blind_names} />
                </div>
              </div>

              {phase !== "done" && (
                <div className="mt-5">
                  <Stepper steps={journey.steps} />
                </div>
              )}

              <nav aria-label="Job pages" className="no-scrollbar -mx-4 mt-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                <ul className="flex">
                  {tabs.map((t, i) => {
                    const on = t.slug === slug;
                    return (
                      <li key={t.slug}>
                        <Link
                          href={t.slug ? `${base}/${t.slug}` : base}
                          transitionTypes={i > activeIndex ? FORWARD : BACK}
                          aria-current={on ? "page" : undefined}
                          className={cn(
                            "relative flex h-10 items-center gap-1.5 px-3 text-sm whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                            i === 0 && "pl-0",
                            on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {t.label}
                          {next.tone === "you" && t.slug === target && <span className="size-1.5 rounded-full bg-warning" title="Needs your decision" />}
                          {on && (
                            <motion.span
                              layoutId="job-tab"
                              className={cn("absolute right-3 bottom-0 left-3 h-0.5 rounded-t bg-primary", i === 0 && "left-0")}
                              transition={{ type: "spring", stiffness: 500, damping: 40 }}
                            />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </div>
          </div>
        )}

        {!personal && lateScoring && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-8" data-print="hide">
            <NextStep
              tone="idle"
              title={`${plural(newcomers, "late applicant")} not scored yet`}
              body={
                phase === "done"
                  ? "They are scored on the same criteria, ranked with everyone else, and you choose again. Earlier decisions stay."
                  : "Score them before you decide: the shortlist is then suggested again with them included."
              }
              action={
                <Button onClick={() => nextRound.mutate()} disabled={nextRound.isPending}>
                  {nextRound.isPending && <Loader2 className="animate-spin" data-icon="inline-start" />}
                  Score {newcomers === 1 ? "them" : `all ${newcomers}`}
                </Button>
              }
            />
          </div>
        )}
        {!personal && banner && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-8" data-print="hide">
            <NextStep
              tone={next.tone}
              title={next.title}
              body={next.body}
              action={
                next.action && (
                  <Button
                    onClick={() => (target ? router.push(`${base}/${target}`, { transitionTypes: FORWARD }) : start.mutate())}
                    disabled={start.isPending}
                  >
                    {next.action.label}
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                )
              }
            />
          </div>
        )}
        {children}
      </CandidateNamesProvider>
    </Ctx.Provider>
  );
}

const AFTER: Partial<Record<Phase, AfterUpload>> = { idle: "start", done: "round", shortlist_approval: "round" };
const ADD_NOTE: Record<AfterUpload, string> = {
  start: "Screening starts as soon as they are in.",
  round: "Only the new people are scored, on the same criteria as everyone else. Then you choose again, with them in the ranking.",
  wait: "This job is busy or waiting for you. The new people are saved now and scored in turn.",
};

/** Adding people works at any time, also after a job has finished. */
function AddResumes({ jobId, phase }: { jobId: string; phase: Phase }) {
  const [open, setOpen] = useState(false);
  const then = AFTER[phase] ?? "wait";
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} aria-label="Add resumes">
        <FilePlus2 data-icon="inline-start" />
        <span className="hidden sm:inline">Add resumes</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add resumes</DialogTitle>
            <DialogDescription>{ADD_NOTE[then]}</DialogDescription>
          </DialogHeader>
          <ResumeUpload jobId={jobId} then={then} onStarted={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Everything about a job that is not a daily step. */
function JobMenu({ jobId, title, total, blind }: { jobId: string; title: string; total: number; blind: boolean }) {
  const router = useRouter();
  const remove = useDeleteJob(jobId);
  const settings = useJobSettings(jobId);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More for this job" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {MORE.map(({ slug, label, icon: Icon }) => (
            <DropdownMenuItem key={slug} onClick={() => router.push(`/jobs/${jobId}/${slug}`, { transitionTypes: FORWARD })}>
              <Icon />
              {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          {/* Saved on the job, so everyone sees the same view of it. The AI never sees names either way. */}
          <DropdownMenuCheckboxItem checked={blind} onCheckedChange={(on) => settings.mutate({ blind_names: on })}>
            <EyeOff />
            Hide names
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2 />
            Delete job
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${title}?`}
        description={`This removes the job${total ? `, its ${plural(total, "candidate")}, their resumes, scores and interviews` : " and its criteria"}. It cannot be undone.`}
        confirmLabel="Delete job"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSuccess: () => router.push("/jobs", { transitionTypes: BACK }) })}
      />
    </>
  );
}
