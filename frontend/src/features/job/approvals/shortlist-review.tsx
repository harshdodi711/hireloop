"use client";

import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { ScoreBar } from "@/components/hl/score-bar";
import { Chip, MatchChip } from "@/components/hl/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDecide } from "@/lib/api/hooks";
import type { ShortlistPending } from "@/lib/api/types";
import { plural } from "@/lib/format";

import { useCandidateLabel } from "../candidate-names";

export function ShortlistReview({
  jobId,
  pending,
  onOpenCandidate,
}: {
  jobId: string;
  pending: ShortlistPending;
  onOpenCandidate: (id: string) => void;
}) {
  const decide = useDecide(jobId);
  const label = useCandidateLabel();
  const [selected, setSelected] = useState<string[]>(pending.suggested);
  const [rejecting, setRejecting] = useState(false);

  const suggested = new Set(pending.suggested);
  const changed =
    selected.length !== pending.suggested.length || selected.some((id) => !suggested.has(id));

  const toggle = (id: string, on: boolean) =>
    setSelected((cur) => (on ? [...cur, id] : cur.filter((x) => x !== id)));

  return (
    <section className="rounded-xl border border-dashed border-ai-border bg-ai-soft/40">
      <header className="border-b border-dashed border-ai-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          Shortlist <AiLabel>AI suggestion</AiLabel>
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Candidates are ranked by how well they match. The AI suggests only people who meet every required criterion.
          You make the final call: tick anyone you want to interview, though those missing a required criterion are flagged.
        </p>
      </header>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10" />
            <TableHead className="w-12">Rank</TableHead>
            <TableHead>Candidate</TableHead>
            <TableHead className="w-56">Match</TableHead>
            <TableHead>Missing required criteria</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pending.candidates.map((c) => {
            const isChecked = selected.includes(c.candidate_id);
            const override = isChecked && !suggested.has(c.candidate_id);
            return (
              <TableRow key={c.candidate_id} data-state={isChecked ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={(v) => toggle(c.candidate_id, v === true)}
                    aria-label={`Shortlist ${label(c.candidate_id, { fallbackName: c.display_name })}`}
                  />
                </TableCell>
                <TableCell className="num text-muted-foreground">#{c.rank}</TableCell>
                <TableCell>
                  <button
                    type="button"
                    className="font-medium hover:underline"
                    onClick={() => onOpenCandidate(c.candidate_id)}
                  >
                    {label(c.candidate_id, { fallbackName: c.display_name })}
                  </button>
                  <span className="ml-2 inline-flex gap-1.5 align-middle">
                    {suggested.has(c.candidate_id) && <AiLabel>Suggested</AiLabel>}
                    {override && <Chip tone="warning">Your override</Chip>}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <ScoreBar value={c.score} className="w-24" />
                    <MatchChip score={c.score} />
                  </div>
                </TableCell>
                <TableCell>
                  {c.must_have_gaps.length === 0 ? (
                    <span className="text-xs text-muted-foreground">None</span>
                  ) : (
                    <span className="flex flex-wrap gap-1.5">
                      {c.must_have_gaps.map((g) => (
                        <Chip key={g} tone="warning">
                          {g}
                        </Chip>
                      ))}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-ai-border px-4 py-3">
        <p className="text-xs text-muted-foreground">
          {selected.length === 0
            ? "Select at least one candidate to continue."
            : `${plural(selected.length, "candidate")} selected${changed ? " (differs from the AI suggestion)" : ""}.`}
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
        description="The run ends here. No interview kits or emails are created. Scores and evidence stay available."
        confirmLabel="Reject and end run"
        destructive
        pending={decide.isPending}
        onConfirm={() => decide.mutate({ approved: false }, { onSuccess: () => setRejecting(false) })}
      />
    </section>
  );
}
