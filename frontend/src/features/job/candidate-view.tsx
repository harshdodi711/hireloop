"use client";

import { ChevronLeft, ChevronRight, FileSearch, GitCompareArrows, Loader2, MoreHorizontal, RotateCcw, ShieldAlert, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Segmented } from "@/components/hl/controls";
import { Hint } from "@/components/hl/hint";
import { BACK, FORWARD, Morph } from "@/components/hl/motion";
import { EmptyState, Page } from "@/components/hl/page";
import { ScoreRing } from "@/components/hl/score-ring";
import { MatchChip, StageBadge } from "@/components/hl/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { InterviewPanel } from "@/features/interviews/interview-panel";
import { useCandidateDetail, useDeleteCandidate, useRanking, useRescore, useWarm } from "@/lib/api/hooks";
import { buildVerdict } from "@/lib/verdict";

import { useCandidateLabel, useNamesHidden } from "./candidate-names";
import { EvidenceBoard, resumePassages } from "./evidence-board";
import { ResumePdf } from "./resume-file";
import { useWorkspace } from "./workspace";

export function CandidatePage() {
  const { candidate } = useParams<{ candidate: string }>();
  return <CandidateView key={candidate} candidateId={candidate} />;
}

type View = "scores" | "resume" | "interview";

/** One candidate, three views: the scores with their proof, the original resume, the interview. */
function CandidateView({ candidateId }: { candidateId: string }) {
  const { jobId, candidates, stageOf } = useWorkspace();
  const router = useRouter();
  const label = useCandidateLabel();
  const ranking = useRanking(jobId);
  const detail = useCandidateDetail(jobId, candidateId);
  const rescore = useRescore(jobId);
  const hidden = useNamesHidden();
  const path = usePathname();
  const params = useSearchParams();
  // The view is in the address, so a link, a reload and the next candidate all keep it.
  const asked = params.get("view");
  const view: View = asked === "resume" || asked === "interview" ? asked : "scores";
  const show = (v: View) => window.history.replaceState(null, "", v === "scores" ? path : `${path}?view=${v}`);
  const suffix = view === "scores" ? "" : `?view=${view}`;

  const rows = useMemo(() => ranking.data?.ranking ?? [], [ranking.data]);
  const mine = rows.find((r) => r.candidate_id === candidateId);
  const candidate = candidates.find((c) => c.id === candidateId);

  // Best match first, then the people without a score.
  const order = useMemo(() => {
    const ranked = rows.map((r) => r.candidate_id);
    return [...ranked, ...candidates.map((c) => c.id).filter((id) => !ranked.includes(id))];
  }, [rows, candidates]);
  const at = order.indexOf(candidateId);
  const before = at > 0 ? order[at - 1] : undefined;
  const after = order[at + 1];
  const href = (id: string) => `/jobs/${jobId}/candidates/${id}${suffix}`;

  // The people on either side are the likely next clicks.
  const warm = useWarm();
  useEffect(() => {
    if (before) warm(jobId, before);
    if (after) warm(jobId, after);
  }, [before, after, jobId, warm]);

  // J and K step through people, like most review tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" && after) router.push(`/jobs/${jobId}/candidates/${after}${suffix}`, { transitionTypes: FORWARD });
      if (e.key === "k" && before) router.push(`/jobs/${jobId}/candidates/${before}${suffix}`, { transitionTypes: BACK });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [after, before, jobId, router, suffix]);

  if (!candidate) {
    return (
      <Page>
        <EmptyState
          title="Candidate not found"
          description="They may have been removed from this job."
          action={
            <Link href={`/jobs/${jobId}`} transitionTypes={BACK} className={buttonVariants({ variant: "outline" })}>
              All candidates
            </Link>
          }
        />
      </Page>
    );
  }

  const d = detail.data;
  const stage = stageOf(candidate);
  const verdict = d ? buildVerdict(d.evaluations, d.rank?.score ?? null) : null;
  const questions = d?.interview_questions ?? [];
  const next = order.find((id) => id !== candidateId && rows.some((r) => r.candidate_id === id));

  return (
    <Page className="space-y-6">
      <header>
        <div className="mb-5 flex items-center justify-between gap-3" data-print="hide">
          <Link
            href={`/jobs/${jobId}`}
            transitionTypes={BACK}
            className="inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft className="size-4" aria-hidden />
            All candidates
          </Link>
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span className="mr-2 tabular-nums">
              {at + 1} of {order.length}
            </span>
            {[
              { id: before, types: BACK, name: "Previous candidate (K)", Icon: ChevronLeft },
              { id: after, types: FORWARD, name: "Next candidate (J)", Icon: ChevronRight },
            ].map(({ id, types, name, Icon }) =>
              id ? (
                <Link key={name} href={href(id)} transitionTypes={types} aria-label={name} title={name} className={buttonVariants({ variant: "outline", size: "icon" })}>
                  <Icon />
                </Link>
              ) : (
                <Button key={name} variant="outline" size="icon" disabled aria-label={name}>
                  <Icon />
                </Button>
              ),
            )}
            <CandidateMenu
              jobId={jobId}
              candidateId={candidateId}
              name={label(candidateId)}
              compareWith={mine ? next : undefined}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <Morph name={`who-${candidateId}`}>
            <Avatar label={label(candidateId)} className="size-16 text-xl" />
          </Morph>
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="font-heading text-4xl font-semibold tracking-tight">{label(candidateId)}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StageBadge stage={stage} />
              {mine && <MatchChip score={mine.score} />}
              {mine && (
                <span className="text-sm text-muted-foreground tabular-nums">
                  Ranked {mine.rank} of {rows.length}
                </span>
              )}
            </div>
          </div>
          {mine && (
            <Morph name={`score-${candidateId}`}>
              <ScoreRing value={mine.score} size={84} />
            </Morph>
          )}
        </div>
        {verdict && <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">{verdict.text}</p>}
      </header>

      <div data-print="hide">
        <Segmented
          label="View"
          value={view}
          onChange={show}
          className="h-10 [&_button]:px-5 [&_button]:text-sm"
          options={[
            { value: "scores", label: "Scores" },
            { value: "resume", label: "Resume" },
            ...(questions.length > 0 ? [{ value: "interview" as const, label: "Interview" }] : []),
          ]}
        />
      </div>

      {view === "resume" ? (
        <ResumePdf jobId={jobId} candidateId={candidateId} label={label(candidateId)} hidden={hidden} className="surface h-[calc(100dvh-7rem)] min-h-[32rem] overflow-hidden rounded-lg" />
      ) : detail.error ? (
        <EmptyState title="Could not load this candidate" description={detail.error.message} />
      ) : !d ? (
        <div className="grid gap-6 lg:grid-cols-2" aria-busy>
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      ) : view === "interview" && questions.length > 0 ? (
        <InterviewPanel jobId={jobId} detail={d} />
      ) : (
        <>
          {d.flags.includes("hidden_text_removed") && (
            <Notice icon={<ShieldAlert />}>
              This resume contained text that people cannot see. It was removed before scoring, because it can be an attempt to steer the AI.
            </Notice>
          )}
          {d.flags.includes("critic_adjusted") && (
            <Notice icon={<TriangleAlert />}>The quote check lowered at least one score because the quotes did not fully support it. Those scores are marked below.</Notice>
          )}
          <EvidenceBoard
            evaluations={d.evaluations}
            passages={resumePassages(d.chunks)}
            wanted={params.get("criterion")}
            nothing="Nothing in the resume speaks to this."
            title="What the AI read"
            note={
              <>
                Personal details masked
                <Hint>Names, contact details, gender, age and college are removed before the AI reads the resume. Marked passages are the quotes behind the scores.</Hint>
                <button type="button" onClick={() => show("resume")} className="ml-1 font-medium text-primary hover:underline" data-print="hide">
                  See the original
                </button>
              </>
            }
            empty={
              <EmptyState
                icon={<FileSearch />}
                title="Not scored"
                description={
                  stage === "needs_review"
                    ? "The AI could not back its scores with quotes from this resume, so it gave none. Read the resume and decide yourself, or score it again."
                    : "Scores and their quotes appear here once screening finishes."
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant={stage === "needs_review" ? "default" : "outline"} onClick={() => show("resume")}>
                      Read the resume
                    </Button>
                    {stage === "needs_review" && (
                      <Button variant="outline" onClick={() => rescore.mutate(candidateId)} disabled={rescore.isPending}>
                        {rescore.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <RotateCcw data-icon="inline-start" />}
                        Score again
                      </Button>
                    )}
                  </div>
                }
              />
            }
          />
        </>
      )}
    </Page>
  );
}

/** What you do now and then with one person, out of the way of reading about them. */
function CandidateMenu({ jobId, candidateId, name, compareWith }: { jobId: string; candidateId: string; name: string; compareWith?: string }) {
  const router = useRouter();
  const remove = useDeleteCandidate(jobId);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="icon" className="ml-2" aria-label={`More actions for ${name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {compareWith && (
            <>
              <DropdownMenuItem onClick={() => router.push(`/jobs/${jobId}/compare?ids=${candidateId},${compareWith}`, { transitionTypes: FORWARD })}>
                <GitCompareArrows />
                Compare with others
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => setConfirming(true)}>
            <Trash2 />
            Delete candidate
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${name}?`}
        description="This removes their resume, scores and interview from HireLoop. It cannot be undone."
        confirmLabel="Delete candidate"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate(candidateId, { onSuccess: () => router.push(`/jobs/${jobId}`, { transitionTypes: BACK }) })}
      />
    </>
  );
}

function Notice({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}
      {children}
    </p>
  );
}
