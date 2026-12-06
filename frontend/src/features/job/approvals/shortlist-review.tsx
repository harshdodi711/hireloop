"use client";

import { Check, Plus, TriangleAlert, X } from "lucide-react";
import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Chip, MatchChip } from "@/components/hl/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useDecide } from "@/lib/api/hooks";
import type { ShortlistPending } from "@/lib/api/types";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

import { CandidatePanel } from "../candidate-panel";
import { useCandidateLabel } from "../candidate-names";

/**
 * The shortlist decision on one screen: the ranked list on the left (tick who to interview), the
 * selected candidate's full evidence on the right, and approve / reject always at the bottom.
 */
export function ShortlistReview({ jobId, pending }: { jobId: string; pending: ShortlistPending }) {
  const decide = useDecide(jobId);
  const label = useCandidateLabel();
  const [selected, setSelected] = useState<string[]>(pending.suggested);
  const [viewing, setViewing] = useState<string | null>(pending.candidates[0]?.candidate_id ?? null);
  const [rejecting, setRejecting] = useState(false);

  const suggested = new Set(pending.suggested);
  const changed =
    selected.length !== pending.suggested.length || selected.some((id) => !suggested.has(id));
  const toggle = (id: string, on: boolean) =>
    setSelected((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)));
  const name = (id: string, fallback: string) => label(id, { fallbackName: fallback });

  const current = pending.candidates.find((c) => c.candidate_id === viewing);
  const currentIn = !!current && selected.includes(current.candidate_id);

  return (
    <section className="surface overflow-clip rounded-xl">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Choose who to interview</h2>
          <p className="text-xs text-muted-foreground">
            Ticked candidates move to the AI Interview queue and get 5 tailored questions. Click a name to see why
            they scored that way.
          </p>
        </div>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AiLabel>AI suggests {pending.suggested.length}</AiLabel>
          of {plural(pending.candidates.length, "candidate")}
        </span>
      </header>

      <div className="grid lg:h-[min(70vh,44rem)] lg:grid-cols-[19rem_1fr]">
        <ul
          aria-label="Ranked candidates"
          className="max-h-80 divide-y overflow-y-auto border-b lg:max-h-none lg:border-r lg:border-b-0"
        >
          {pending.candidates.map((c) => {
            const isIn = selected.includes(c.candidate_id);
            const isViewed = c.candidate_id === viewing;
            const override = isIn && !suggested.has(c.candidate_id);
            const display = name(c.candidate_id, c.display_name);
            return (
              <li
                key={c.candidate_id}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 transition-colors",
                  isViewed ? "bg-accent" : "hover:bg-muted/50",
                )}
              >
                <Checkbox
                  checked={isIn}
                  onCheckedChange={(v) => toggle(c.candidate_id, v === true)}
                  aria-label={`Interview ${display}`}
                />
                <button
                  type="button"
                  onClick={() => setViewing(c.candidate_id)}
                  aria-current={isViewed ? "true" : undefined}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="flex items-center gap-2">
                    <span className="num text-xs text-muted-foreground">#{c.rank}</span>
                    <span className="truncate text-sm font-medium">{display}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5">
                    <MatchChip score={c.score} />
                    {suggested.has(c.candidate_id) && <AiLabel>Suggested</AiLabel>}
                    {override && <Chip tone="warning">Your pick</Chip>}
                    {c.must_have_gaps.length > 0 && (
                      <span
                        className="inline-flex items-center gap-1 text-xs text-warning"
                        title={`Missing: ${c.must_have_gaps.join(", ")}`}
                      >
                        <TriangleAlert className="size-3" aria-hidden />
                        {c.must_have_gaps.length} missing
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="min-h-0 overflow-y-auto">
          {current ? (
            <>
              <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-card/95 px-4 py-2.5 backdrop-blur">
                {current.must_have_gaps.length > 0 ? (
                  <p className="flex items-center gap-1.5 text-xs text-warning">
                    <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                    Missing required: {current.must_have_gaps.join(", ")}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Meets every required criterion.</p>
                )}
                <Button
                  size="sm"
                  variant={currentIn ? "outline" : "default"}
                  onClick={() => toggle(current.candidate_id, !currentIn)}
                >
                  {currentIn ? (
                    <>
                      <X data-icon="inline-start" />
                      Remove from interviews
                    </>
                  ) : (
                    <>
                      <Plus data-icon="inline-start" />
                      Add to interviews
                    </>
                  )}
                </Button>
              </div>
              <CandidatePanel jobId={jobId} candidateId={current.candidate_id} />
            </>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Select a candidate to see their evidence.</p>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-4 py-3">
        <p className="flex items-center gap-1.5 text-sm">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">Tick at least one candidate to continue.</span>
          ) : (
            <>
              <Check className="size-4 text-success" aria-hidden />
              <span className="font-medium">{plural(selected.length, "candidate")} to interview</span>
              {changed && <span className="text-muted-foreground">· changed from the AI suggestion</span>}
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
                candidate_ids: pending.candidates
                  .map((c) => c.candidate_id)
                  .filter((id) => selected.includes(id)),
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
        description="The run ends here. No AI interview scripts are created. Scores and evidence stay available."
        confirmLabel="Reject and end run"
        destructive
        pending={decide.isPending}
        onConfirm={() => decide.mutate({ approved: false }, { onSuccess: () => setRejecting(false) })}
      />
    </section>
  );
}
