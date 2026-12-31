"use client";

import { Check, CircleAlert, ExternalLink, Link2, Loader2, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { Panel } from "@/components/hl/charts";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Rise } from "@/components/hl/motion";
import { EmptyState } from "@/components/hl/page";
import { ScoreRing } from "@/components/hl/score-ring";
import { Chip } from "@/components/hl/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EvidenceBoard, type Passage } from "@/features/job/evidence-board";
import type { CandidateDetail, Interview, InterviewReport } from "@/lib/api/client";
import { useInterview, useInterviewLink, useRetryReport } from "@/lib/api/hooks";
import { formatSlot, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

import { CopyButton, Questions } from "./kits";

/** Everything about one person's interview: the invitation, the conversation and the report. */
export function InterviewPanel({ jobId, detail }: { jobId: string; detail: CandidateDetail }) {
  const interview = useInterview(jobId, detail.id);
  if (interview.error) return <EmptyState title="Could not load the interview" description={interview.error.message} />;
  if (interview.isPending) return <Skeleton className="h-64 w-full" />;

  const it = interview.data;
  const said = (it?.messages.length ?? 0) > 0;
  return (
    <div className="space-y-8">
      {it?.status === "finished" ? <Finished jobId={jobId} detail={detail} interview={it} /> : <Invitation jobId={jobId} candidateId={detail.id} interview={it} />}
      {!it?.report && said && it && (
        <section>
          <h2 className="mb-3 font-heading text-lg font-semibold tracking-tight">The conversation{it.status === "in_progress" && " so far"}</h2>
          <Transcript interview={it} />
        </section>
      )}
      {!said && (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-lg font-semibold tracking-tight">Prepared questions</h2>
            <CopyButton
              text={detail.interview_questions.map((q, i) => `${i + 1}. ${q.question}\n   Checks ${q.criterion}: ${q.why}`).join("\n\n")}
              label="Copy questions"
            />
          </div>
          <div className="surface rounded-lg px-6 py-6">
            <Questions questions={detail.interview_questions} />
          </div>
        </section>
      )}
    </div>
  );
}

function Invitation({ jobId, candidateId, interview }: { jobId: string; candidateId: string; interview: Interview | null }) {
  const make = useInterviewLink(jobId, candidateId);
  const [replacing, setReplacing] = useState(false);
  const url = interview?.token ? `${window.location.origin}/interview/${interview.token}` : null;

  if (!interview || !url)
    return (
      <section className="surface flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-lg px-6 py-5">
        <div className="max-w-2xl">
          <h2 className="font-heading text-lg font-semibold tracking-tight">Invite them to a written interview with the AI</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            It asks the questions below, follows up when an answer is vague, and scores what they said with quotes. You get a private link to send them. Nothing is sent from here.
          </p>
        </div>
        <Button onClick={() => make.mutate()} disabled={make.isPending}>
          {make.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Link2 data-icon="inline-start" />}
          Create interview link
        </Button>
      </section>
    );

  const live = interview.status === "in_progress" && !interview.expired;
  return (
    <section className="surface rounded-lg px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-heading text-lg font-semibold tracking-tight">
          Interview link
          {interview.expired ? <Chip tone="warning">Expired</Chip> : live ? <Chip tone="ai">In progress</Chip> : <Chip>Not started</Chip>}
        </h2>
        <p className="text-sm text-muted-foreground">
          {interview.answered_questions > 0 && `${interview.answered_questions} of ${interview.total_questions} answered. `}
          {interview.expired ? "Make a new link to let them continue." : `Works until ${formatSlot(interview.expires_at)}`}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <code className={cn("min-w-0 flex-1 basis-72 truncate rounded-md bg-muted px-3 py-2 font-mono text-xs", interview.expired && "text-muted-foreground line-through")}>{url}</code>
        {!interview.expired && (
          <>
            <CopyButton text={url} label="Copy link" />
            <a href={url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <ExternalLink data-icon="inline-start" />
              Open
            </a>
          </>
        )}
        <Button variant={interview.expired ? "default" : "outline"} onClick={() => (interview.expired ? make.mutate() : setReplacing(true))} disabled={make.isPending}>
          {make.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <RefreshCw data-icon="inline-start" />}
          New link
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Anyone with this link can answer as this candidate, so send it only to them.</p>
      <ConfirmDialog
        open={replacing}
        onOpenChange={setReplacing}
        title="Replace the link?"
        description="The current link stops working at once. Answers already given are kept."
        confirmLabel="Make a new link"
        pending={make.isPending}
        onConfirm={() => make.mutate(undefined, { onSuccess: () => setReplacing(false) })}
      />
    </section>
  );
}

function Finished({ jobId, detail, interview }: { jobId: string; detail: CandidateDetail; interview: Interview }) {
  const retry = useRetryReport(jobId, detail.id);
  if (interview.report) return <Report detail={detail} interview={interview} report={interview.report} />;
  if (interview.report_error)
    return (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-warning/50 bg-warning-soft px-6 py-5">
        <div className="flex items-start gap-3">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div>
            <h2 className="font-heading text-lg font-semibold tracking-tight">The interview is done, the report is not</h2>
            <p className="mt-0.5 text-sm text-muted-foreground first-letter:uppercase">{interview.report_error} Every answer is saved below.</p>
          </div>
        </div>
        <Button onClick={() => retry.mutate()} disabled={retry.isPending}>
          {retry.isPending && <Loader2 className="animate-spin" data-icon="inline-start" />}
          Write the report again
        </Button>
      </section>
    );
  return (
    <section className="flex items-center gap-3 rounded-lg border border-ai-border bg-ai-soft px-6 py-5" role="status">
      <Loader2 className="size-5 animate-spin text-ai" aria-hidden />
      <div>
        <h2 className="font-heading text-lg font-semibold tracking-tight">Reading the answers…</h2>
        <p className="text-sm text-muted-foreground">Each score is checked against what they wrote. The report appears here by itself.</p>
      </div>
    </section>
  );
}

function Report({ detail, interview, report }: { detail: CandidateDetail; interview: Interview; report: InterviewReport }) {
  const resume = new Map(detail.evaluations.map((e) => [e.criterion, e]));
  const rows = report.scores.map((s) => ({ name: s.criterion, before: resume.get(s.criterion)?.score ?? null, after: s.score }));
  const minutes = interview.started_at && interview.finished_at ? Math.max(1, Math.round((Date.parse(interview.finished_at) - Date.parse(interview.started_at)) / 60_000)) : null;

  return (
    <>
      <Rise className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <section className="surface rounded-lg px-6 py-6 text-center">
          <div className="flex justify-center">
            <ScoreRing value={report.overall} size={112} />
          </div>
          <h2 className="mt-3 font-heading text-lg font-semibold tracking-tight">Interview score</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {interview.answered_questions} of {plural(interview.total_questions, "question")} answered
            {minutes !== null && ` in ${plural(minutes, "minute")}`}. It does not change the resume ranking.
          </p>
          <AiLabel className="mt-4">Scored by AI, decided by you</AiLabel>
        </section>
        <Panel
          title="On paper and in the interview"
          note="Each line runs from the score on paper to the score after they explained it."
          table={{ head: ["Criterion", "Resume", "Interview"], rows: rows.map((r) => [r.name, r.before?.toFixed(1) ?? "Not scored", r.after.toFixed(1)]) }}
        >
          <Shift rows={rows} />
          {report.not_asked.length > 0 && <p className="mt-4 text-sm text-muted-foreground">Not reached: {report.not_asked.join(", ")}.</p>}
        </Panel>
      </Rise>
      <EvidenceBoard
        evaluations={report.scores.map((s) => ({ ...s, weight: resume.get(s.criterion)?.weight ?? null, must_have: resume.get(s.criterion)?.must_have ?? false }))}
        passages={answers(interview)}
        nothing="Nothing they said speaks to this."
        title="The conversation"
        empty={<EmptyState title="No scores" />}
      />
    </>
  );
}

/** Resume score to interview score, one row per criterion. */
function Shift({ rows }: { rows: { name: string; before: number | null; after: number }[] }) {
  const x = (score: number) => `${(score / 5) * 100}%`;
  return (
    <div>
      <ul className="mb-4 flex gap-5 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2 border-muted-foreground" aria-hidden /> Resume
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" aria-hidden /> Interview
        </li>
      </ul>
      <ul className="space-y-3.5">
        {rows.map((r, i) => (
          <li key={r.name} className="grid grid-cols-1 items-center gap-x-5 gap-y-1.5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_5.5rem]">
            <span className="text-sm">{r.name}</span>
            <span className="relative mx-1.5 block h-4" aria-hidden>
              <span className="absolute inset-x-0 top-1/2 h-px bg-border" />
              {r.before !== null && (
                <>
                  <motion.span
                    className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-primary/50"
                    initial={{ left: x(r.before), right: `calc(100% - ${x(r.before)})` }}
                    animate={{ left: x(Math.min(r.before, r.after)), right: `calc(100% - ${x(Math.max(r.before, r.after))})` }}
                    transition={{ duration: 0.7, delay: 0.25 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
                  />
                  <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-muted-foreground bg-card" style={{ left: x(r.before) }} />
                </>
              )}
              <motion.span
                className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-primary ring-2 ring-card"
                initial={{ left: x(r.before ?? 0) }}
                animate={{ left: x(r.after) }}
                transition={{ duration: 0.7, delay: 0.25 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span className="text-sm tabular-nums sm:text-right">
              <span className="text-muted-foreground">{r.before?.toFixed(1) ?? "none"} to </span>
              <span className="font-medium">{r.after.toFixed(1)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Each answer with what the interviewer said right before it. */
function answers(interview: Interview): Passage[] {
  return interview.messages.flatMap((msg, i) => {
    if (msg.kind !== "answer") return [];
    const asked = interview.messages[i - 1];
    return [
      {
        id: msg.id,
        title: asked?.kind === "follow_up" ? `Question ${msg.question + 1}, follow-up` : asked?.kind === "clarify" ? `Question ${msg.question + 1}, asked again` : `Question ${msg.question + 1}`,
        before: asked && <p className="mb-2 text-sm leading-relaxed text-muted-foreground">{asked.text}</p>,
        text: msg.text,
      },
    ];
  });
}

/** The conversation without scores, while it is going on or when there is no report. */
function Transcript({ interview }: { interview: Interview }) {
  const waiting = interview.status === "in_progress" && interview.messages.at(-1);
  return (
    <ol className="surface space-y-6 rounded-lg px-6 py-6">
      {answers(interview).map((a) => (
        <li key={a.id}>
          <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
            <Check className="size-4 text-success" aria-hidden />
            {a.title}
          </p>
          {a.before}
          <p className="max-w-prose text-sm leading-relaxed whitespace-pre-wrap">{a.text}</p>
        </li>
      ))}
      {waiting && (
        <li className="flex items-start gap-2 text-sm text-muted-foreground">
          <span className="mt-1.5 size-2 shrink-0 animate-pulse rounded-full bg-ai" aria-hidden />
          <span>
            <span className="font-medium text-foreground">Waiting for their answer.</span> {waiting.text}
          </span>
        </li>
      )}
    </ol>
  );
}
