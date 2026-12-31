"use client";

import { ArrowUpRight, Check, Plus, TriangleAlert, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { FORWARD } from "@/components/hl/motion";
import { ScoreRing } from "@/components/hl/score-ring";
import { Chip } from "@/components/hl/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useCandidateDetail, useDecide } from "@/lib/api/hooks";
import type { ShortlistPending } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buildVerdict } from "@/lib/verdict";

import { useCandidateLabel, useNamesHidden } from "../candidate-names";
import { resumePassages } from "../evidence-board";
import { ResumeButton } from "../resume-file";
import { byWeight, ScoreList } from "../score-list";

/**
 * The shortlist decision on one screen: the ranked list on the left (tick who to interview), the
 * selected candidate's evidence on the right, and approve or reject always at the bottom.
 */
export function ShortlistReview({ jobId, pending }: { jobId: string; pending: ShortlistPending }) {
  const decide = useDecide(jobId);
  const label = useCandidateLabel();
  const hidden = useNamesHidden();
  const [ticked, setSelected] = useState<string[]>(pending.suggested);
  // Someone may be deleted while this page is open.
  const selected = ticked.filter((id) => pending.candidates.some((c) => c.candidate_id === id));
  const [viewing, setViewing] = useState<string | null>(pending.candidates[0]?.candidate_id ?? null);
  const [rejecting, setRejecting] = useState(false);

  const suggested = new Set(pending.suggested);
  const changed = selected.length !== pending.suggested.length || selected.some((id) => !suggested.has(id));
  const toggle = (id: string, on: boolean) => setSelected((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)));
  const name = (id: string, fallback: string) => label(id, { fallbackName: fallback });

  const current = pending.candidates.find((c) => c.candidate_id === viewing);
  const currentIn = !!current && selected.includes(current.candidate_id);

  return (
    <section className="surface overflow-clip rounded-lg">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-5 py-4">
        <div>
          <h2 className="font-heading text-lg font-semibold tracking-tight">Choose who to interview</h2>
          <p className="text-sm text-muted-foreground">Everyone you tick gets five questions of their own. Open a name to see what is behind the score.</p>
        </div>
        <AiLabel>AI suggests {pending.suggested.length}</AiLabel>
      </header>

      <div className="grid lg:h-[min(70vh,46rem)] lg:grid-cols-[20rem_1fr]">
        <ul aria-label="Ranked candidates" className="max-h-80 overflow-y-auto border-b p-1.5 lg:max-h-none lg:border-r lg:border-b-0">
          {pending.candidates.map((c) => {
            const isIn = selected.includes(c.candidate_id);
            const isViewed = c.candidate_id === viewing;
            const display = name(c.candidate_id, c.display_name);
            return (
              <li key={c.candidate_id} className="relative">
                {isViewed && <motion.span layoutId="shortlist-viewing" className="absolute inset-0 rounded-md bg-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <div className="relative flex items-center gap-3 px-3">
                  <Checkbox checked={isIn} onCheckedChange={(v) => toggle(c.candidate_id, v === true)} aria-label={`Interview ${display}`} />
                  <button
                    type="button"
                    onClick={() => setViewing(c.candidate_id)}
                    aria-current={isViewed ? "true" : undefined}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-sm py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        <span className="mr-1.5 text-muted-foreground tabular-nums">{c.rank}</span>
                        {display}
                      </span>
                      <span className={cn("block truncate text-xs", c.must_have_gaps.length ? "text-warning" : "text-muted-foreground")} title={c.must_have_gaps.join(", ")}>
                        {c.must_have_gaps.length ? `Missing ${c.must_have_gaps.join(", ")}` : "Meets every requirement"}
                      </span>
                    </span>
                    {isIn && !suggested.has(c.candidate_id) && <Chip>Your pick</Chip>}
                    <ScoreRing value={c.score} size={34} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="min-h-0 overflow-y-auto">
          {current ? (
            <>
              <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-card px-5 py-3">
                <h3 className="font-heading text-base font-semibold">{name(current.candidate_id, current.display_name)}</h3>
                <div className="flex gap-2">
                  <Link href={`/jobs/${jobId}/candidates/${current.candidate_id}`} transitionTypes={FORWARD} className={buttonVariants({ variant: "ghost" })}>
                    Full profile
                    <ArrowUpRight data-icon="inline-end" />
                  </Link>
                  <ResumeButton jobId={jobId} candidateId={current.candidate_id} label={name(current.candidate_id, current.display_name)} hidden={hidden} />
                  <Button variant={currentIn ? "outline" : "default"} onClick={() => toggle(current.candidate_id, !currentIn)}>
                    {currentIn ? <X data-icon="inline-start" /> : <Plus data-icon="inline-start" />}
                    {currentIn ? "Remove" : "Add to interviews"}
                  </Button>
                </div>
              </div>
              <Evidence key={current.candidate_id} jobId={jobId} candidateId={current.candidate_id} />
            </>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Select a candidate to see their evidence.</p>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
        <p className="flex items-center gap-1.5 text-sm" aria-live="polite">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">Tick at least one candidate to continue.</span>
          ) : (
            <>
              <Check className="size-4 text-success" aria-hidden />
              <span className="font-medium">{plural(selected.length, "candidate")} to interview</span>
              <AnimatePresence>
                {changed && (
                  <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-muted-foreground">
                    changed from the AI&apos;s suggestion
                  </motion.span>
                )}
              </AnimatePresence>
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setRejecting(true)} disabled={decide.isPending}>
            Reject shortlist
          </Button>
          <Button
            disabled={selected.length === 0 || decide.isPending}
            onClick={() =>
              decide.mutate({
                approved: true,
                // Keep the ranking order, whatever order the boxes were ticked in.
                candidate_ids: pending.candidates.map((c) => c.candidate_id).filter((id) => selected.includes(id)),
              })
            }
          >
            Approve {plural(selected.length, "candidate")}
          </Button>
        </div>
      </footer>

      <ConfirmDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title="Reject the whole shortlist?"
        description="The run ends here and no interview questions are written. Scores and evidence stay available."
        confirmLabel="Reject and end run"
        destructive
        pending={decide.isPending}
        onConfirm={() => decide.mutate({ approved: false }, { onSuccess: () => setRejecting(false) })}
      />
    </section>
  );
}

function Evidence({ jobId, candidateId }: { jobId: string; candidateId: string }) {
  const { data, error } = useCandidateDetail(jobId, candidateId);
  const [open, setOpen] = useState<{ id: string | null; quote: string | null }>({ id: null, quote: null });
  const sorted = useMemo(() => byWeight(data?.evaluations ?? []), [data]);

  if (error) return <p className="p-6 text-sm text-muted-foreground">{error.message}</p>;
  if (!data) return <Skeleton className="m-5 h-64" />;
  const flags = [
    data.flags.includes("hidden_text_removed") && "Hidden text was removed from this resume before scoring.",
    data.flags.includes("critic_adjusted") && "The quote check lowered at least one score.",
  ].filter((f): f is string => !!f);

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
      <p className="px-5 pt-4 text-sm text-muted-foreground">{buildVerdict(data.evaluations, data.rank?.score ?? null)?.text}</p>
      {flags.map((f) => (
        <p key={f} className="flex items-center gap-2 px-5 pt-2 text-sm text-warning">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {f}
        </p>
      ))}
      <ScoreList className="mt-3 border-t px-1" evaluations={sorted} passages={resumePassages(data.chunks)} nothing="Nothing in the resume speaks to this." openId={open.id} activeKey={open.quote} onChange={(id, quote) => setOpen({ id, quote })} />
    </motion.div>
  );
}
