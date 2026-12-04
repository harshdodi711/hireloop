"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  ExternalLink,
  FileSearch,
  GitBranch,
  Star,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { EmptyState } from "@/components/hl/page";
import { ScoreBar } from "@/components/hl/score-bar";
import { ScoreRing } from "@/components/hl/score-ring";
import { Hint } from "@/components/hl/hint";
import { Chip, MatchChip } from "@/components/hl/status-badge";
import type { CandidateDetail, CandidateEvaluation } from "@/lib/api/client";
import { formatScore, timeAgo } from "@/lib/format";
import { segmentText, type Quote } from "@/lib/highlight";
import { cn } from "@/lib/utils";

export interface ActiveQuote {
  key: string;
}

const quoteKey = (criterion: string, index: number) => `${criterion}::${index}`;

// ---------- Evidence tab ----------

function EvaluationRow({
  evaluation,
  share,
  chunks,
  open,
  onToggle,
  onShow,
}: {
  evaluation: CandidateEvaluation;
  /** This criterion's weight as a whole-number percentage of the total. */
  share: number | null;
  chunks: Map<string, CandidateDetail["chunks"][number]>;
  open: boolean;
  onToggle: () => void;
  onShow: (key: string, source: "resume" | "github") => void;
}) {
  const unverified = evaluation.score > 0 && evaluation.evidence.length === 0;
  return (
    <li className="border-b last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-1 py-3 text-left outline-none focus-visible:bg-muted/50"
      >
        <ChevronDown
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform",
            !open && "-rotate-90",
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{evaluation.criterion}</span>
            {evaluation.must_have && <Chip tone="warning">Required</Chip>}
            {evaluation.rationale.includes("by the critic") && (
              <Chip tone="warning">Lowered by quote check</Chip>
            )}
            {share !== null && (
              <span
                className="num text-2xs text-muted-foreground"
                title="How much this criterion counts toward the overall score"
              >
                {share}% of score
              </span>
            )}
          </span>
        </span>
        <ScoreBar value={evaluation.score} className="w-40 shrink-0" />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="space-y-3 pb-4 pl-8">
              <p className="text-sm text-muted-foreground">
                {evaluation.rationale}
              </p>
              {unverified && (
                <p className="text-xs text-warning">
                  No verified quote backs this score. Treat it with caution.
                </p>
              )}
              {evaluation.evidence.length === 0 && evaluation.score === 0 && (
                <p className="text-xs text-muted-foreground">
                  No evidence found for this criterion.
                </p>
              )}
              {evaluation.evidence.map((ev, i) => {
                const isGithub = ev.chunk_id.startsWith("github:");
                const chunk = chunks.get(ev.chunk_id);
                return (
                  <figure
                    key={i}
                    className="rounded-md border-l-2 border-ai bg-ai-soft/60 px-3 py-2"
                  >
                    <blockquote className="text-sm">“{ev.quote}”</blockquote>
                    <figcaption className="mt-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {isGithub
                          ? "GitHub profile"
                          : chunk
                            ? `${chunk.section} · page ${chunk.page}`
                            : "Resume"}
                      </span>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        onClick={() =>
                          onShow(
                            quoteKey(evaluation.criterion, i),
                            isGithub ? "github" : "resume",
                          )
                        }
                      >
                        {isGithub ? (
                          <GitBranch className="size-3" aria-hidden />
                        ) : (
                          <FileSearch className="size-3" aria-hidden />
                        )}
                        {isGithub ? "Open GitHub" : "Show in resume"}
                      </button>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

export function EvidenceTab({
  detail,
  onShow,
  action,
}: {
  detail: CandidateDetail;
  onShow: (key: string, source: "resume" | "github") => void;
  /** Shown under the "not scored" message, e.g. a Retry scoring button. */
  action?: React.ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const chunks = useMemo(
    () => new Map(detail.chunks.map((c) => [c.id, c])),
    [detail.chunks],
  );

  if (detail.evaluations.length === 0) {
    return (
      <EmptyState
        icon={<FileSearch />}
        title="Not scored yet"
        description={
          detail.stage === "needs_review"
            ? "The AI could not produce scores it could verify for this resume. Read the resume tab and decide yourself."
            : "Scores and their evidence appear here once screening finishes."
        }
        action={action}
      />
    );
  }

  const totalWeight = detail.evaluations.reduce(
    (sum, e) => sum + (e.weight ?? 0),
    0,
  );
  const sorted = [...detail.evaluations].sort(
    (a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.score - a.score,
  );
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
        <AiLabel>Scored by AI</AiLabel>
        Every score is backed by a quote that appears in the resume. Open a row
        to see the quote and why it earned that score.
      </p>
      <ul>
        {sorted.map((ev) => (
          <EvaluationRow
            key={ev.criterion}
            evaluation={ev}
            share={
              ev.weight !== null && totalWeight > 0
                ? Math.round((ev.weight / totalWeight) * 100)
                : null
            }
            chunks={chunks}
            open={openId === ev.criterion}
            onToggle={() =>
              setOpenId(openId === ev.criterion ? null : ev.criterion)
            }
            onShow={onShow}
          />
        ))}
      </ul>
    </div>
  );
}

// ---------- Resume tab ----------

export function ResumeTab({
  detail,
  activeKey,
}: {
  detail: CandidateDetail;
  activeKey: string | null;
}) {
  // Every cited quote, grouped by the chunk it points into.
  const quotesByChunk = useMemo(() => {
    const map = new Map<string, Quote[]>();
    for (const ev of detail.evaluations) {
      ev.evidence.forEach((e, i) => {
        const list = map.get(e.chunk_id) ?? [];
        list.push({ key: quoteKey(ev.criterion, i), text: e.quote });
        map.set(e.chunk_id, list);
      });
    }
    return map;
  }, [detail.evaluations]);

  useEffect(() => {
    if (!activeKey) return;
    // Wait a frame so the tab content is mounted before scrolling to the highlight.
    const id = requestAnimationFrame(() =>
      document
        .getElementById(`quote-${activeKey}`)
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
    return () => cancelAnimationFrame(id);
  }, [activeKey]);

  if (detail.chunks.length === 0) return <EmptyState title="No resume text" />;

  return (
    <div>
      <p className="mb-4 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
        This is the redacted text the models saw. Names, contact details,
        gender, age and college are masked. Highlighted passages are the quotes
        behind the scores.
      </p>
      <div className="space-y-5">
        {detail.chunks.map((chunk) => {
          const segments = segmentText(
            chunk.text,
            quotesByChunk.get(chunk.id) ?? [],
          );
          return (
            <section key={chunk.id}>
              <h4 className="mb-1 flex items-baseline justify-between text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {chunk.section}
                <span className="num font-normal normal-case">
                  page {chunk.page}
                </span>
              </h4>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">
                {segments.map((seg, i) =>
                  seg.quoteKeys.length === 0 ? (
                    <Fragment key={i}>{seg.text}</Fragment>
                  ) : (
                    <mark
                      key={i}
                      id={`quote-${seg.quoteKeys[0]}`}
                      className={cn(
                        "rounded-sm bg-highlight px-0.5 text-foreground transition-shadow",
                        activeKey &&
                          seg.quoteKeys.includes(activeKey) &&
                          "ring-2 ring-primary",
                      )}
                    >
                      {seg.text}
                    </mark>
                  ),
                )}
              </p>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------- GitHub tab ----------

interface GithubData {
  username?: string;
  public_repos?: number;
  top_languages?: string[];
  last_push?: string | null;
  top_repos?: {
    name: string;
    language: string | null;
    stars: number;
    description: string;
    pushed_at: string | null;
  }[];
}

export function GithubTab({ detail }: { detail: CandidateDetail }) {
  const gh = detail.github as GithubData | null;
  if (!gh) {
    return (
      <EmptyState
        icon={<GitBranch />}
        title="GitHub was not used for this candidate"
        description={
          detail.github_username
            ? "The profile was not looked up (no GitHub token is configured) or no public profile was found. Scores rest on the resume alone."
            : "No GitHub link was found on the resume."
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <a
          href={`https://github.com/${gh.username}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          {gh.username} <ExternalLink className="size-3" aria-hidden />
        </a>
        <span className="text-muted-foreground">
          {gh.public_repos} original repositories
        </span>
        {gh.last_push && (
          <span className="text-muted-foreground">
            last push {timeAgo(gh.last_push)}
          </span>
        )}
      </div>
      {gh.top_languages && gh.top_languages.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {gh.top_languages.map((l) => (
            <Chip key={l}>{l}</Chip>
          ))}
        </div>
      )}
      <ul className="surface divide-y rounded-xl">
        {(gh.top_repos ?? []).map((r) => (
          <li
            key={r.name}
            className="flex items-start justify-between gap-3 px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium">{r.name}</p>
              {r.description && (
                <p className="text-xs text-muted-foreground">{r.description}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
              {r.language && <span>{r.language}</span>}
              <span className="num inline-flex items-center gap-1">
                <Star className="size-3" aria-hidden />
                {r.stars}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Interview tab ----------

export function QuestionsTab({ detail }: { detail: CandidateDetail }) {
  if (detail.interview_questions.length === 0) {
    return (
      <EmptyState
        title="No questions yet"
        description="Interview questions are drafted after you approve the shortlist."
      />
    );
  }
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
        <AiLabel />
        For the interviewer. These are not sent to the candidate.
      </p>
      <ol className="space-y-4">
        {detail.interview_questions.map((q, i) => (
          <li key={i} className="flex gap-3">
            <span className="num mt-0.5 w-5 shrink-0 text-xs text-muted-foreground">
              {i + 1}.
            </span>
            <div>
              <p className="text-sm font-medium">{q.question}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Probes{" "}
                <span className="font-medium text-foreground">
                  {q.criterion}
                </span>
                . {q.why}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ScoreSummary({ detail }: { detail: CandidateDetail }) {
  if (!detail.rank) {
    return (
      <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
        {detail.stage === "needs_review"
          ? "No score: the AI could not score this resume reliably. Read it under the Resume tab and decide yourself."
          : "No score yet."}
      </p>
    );
  }
  const { rank, of, score, must_have_gaps } = detail.rank;
  return (
    <div className="grid items-center gap-x-8 gap-y-3 rounded-xl bg-muted/50 px-4 py-3.5 sm:grid-cols-[auto_auto_1fr]">
      <div className="flex items-center gap-3">
        <ScoreRing value={score} size={56} />
        <div>
          <p className="flex items-center gap-1 text-2xs uppercase tracking-wide text-muted-foreground">
            Overall match
            <Hint>
              Each score is multiplied by how important that criterion is, then
              averaged. 5 is the best possible.
            </Hint>
          </p>
          <p className="mt-0.5 flex items-center gap-2">
            <span className="num text-sm text-muted-foreground">
              {formatScore(score)} / 5
            </span>
            <MatchChip score={score} />
          </p>
        </div>
      </div>
      <div>
        <p className="text-2xs uppercase tracking-wide text-muted-foreground">
          Rank
        </p>
        <p className="num text-xl font-semibold">
          #{rank}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            of {of}
          </span>
        </p>
      </div>
      {must_have_gaps.length > 0 && (
        <div className="min-w-0">
          <p className="flex items-center gap-1 text-2xs uppercase tracking-wide text-muted-foreground">
            Missing required criteria
            <Hint>
              Required criteria are the ones the job cannot do without. A
              candidate who scores below 2 on any is ranked below everyone who
              meets them all.
            </Hint>
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {must_have_gaps.map((g) => (
              <Chip key={g} tone="warning">
                {g}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
