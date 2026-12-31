"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useDecide } from "@/lib/api/hooks";
import type { RubricCriterion, RubricPending } from "@/lib/api/types";

import { validateRubric } from "./validate-rubric";

export function RubricEditor({ jobId, pending }: { jobId: string; pending: RubricPending }) {
  const decide = useDecide(jobId);
  const [criteria, setCriteria] = useState<RubricCriterion[]>(pending.criteria);
  const [rejecting, setRejecting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const edited = JSON.stringify(criteria) !== JSON.stringify(pending.criteria);
  const problem = validateRubric(criteria);

  const patch = (i: number, change: Partial<RubricCriterion>) =>
    setCriteria((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...change } : r)));

  return (
    <section className="rounded-xl border border-dashed border-ai-border bg-ai-soft/40">
      <header className="flex items-start justify-between gap-4 border-b border-dashed border-ai-border px-4 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            Criteria <AiLabel />
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            What every candidate will be scored on, drafted from your job description. Edit anything that is wrong.{" "}
            <strong className="font-medium text-foreground">Importance</strong> (0 to 10) is how much a criterion counts.
            <strong className="font-medium text-foreground"> Required</strong> means the job cannot do without it: a candidate who scores below 2 on a required criterion is ranked below everyone who meets them all.
          </p>
        </div>
      </header>

      <div className="divide-y divide-dashed divide-ai-border">
        {criteria.map((c, i) => (
          <div key={i} className="grid grid-cols-[1fr_5rem_7.5rem_2rem] items-start gap-3 px-4 py-3">
            <div className="space-y-1.5">
              <Input
                aria-label={`Criterion ${i + 1} name`}
                value={c.name}
                onChange={(e) => patch(i, { name: e.target.value })}
                className="font-medium"
              />
              <Input
                aria-label={`Criterion ${i + 1} description`}
                value={c.description}
                onChange={(e) => patch(i, { description: e.target.value })}
                className="text-xs text-muted-foreground"
              />
            </div>
            <label className="space-y-1.5 text-xs text-muted-foreground">
              Importance
              <Input
                type="number"
                min={0}
                max={10}
                step={1}
                value={c.weight}
                onChange={(e) => patch(i, { weight: Number(e.target.value) })}
                className="num"
              />
            </label>
            <label className="flex items-center gap-2 pt-6 text-xs whitespace-nowrap">
              <Switch checked={c.must_have} onCheckedChange={(v) => patch(i, { must_have: v })} aria-label={`${c.name} is required`} />
              Required
            </label>
            <Button
              variant="ghost"
              size="icon"
              className="mt-5"
              aria-label={`Remove ${c.name}`}
              onClick={() => setCriteria((rows) => rows.filter((_, idx) => idx !== i))}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-ai-border px-4 py-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCriteria((rows) => [...rows, { name: "", description: "", weight: 5, must_have: false }])}
        >
          <Plus data-icon="inline-start" />
          Add criterion
        </Button>
        <div className="flex items-center gap-3">
          {problem && <p className="text-xs text-destructive">{problem}</p>}
          <Button variant="outline" onClick={() => setRejecting(true)} disabled={decide.isPending}>
            Reject and redraft
          </Button>
          <Button
            disabled={!!problem || decide.isPending}
            onClick={() =>
              decide.mutate({
                approved: true,
                criteria: criteria.map((c) => ({ ...c, name: c.name.trim(), description: c.description.trim() })),
              })
            }
          >
            {edited ? "Approve with my edits" : "Approve criteria"}
          </Button>
        </div>
      </footer>

      <ConfirmDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title="Reject these criteria?"
        description="The AI drafts a new set. Tell it what was wrong so the next draft is better."
        confirmLabel="Reject and redraft"
        pending={decide.isPending}
        onConfirm={() =>
          decide.mutate({ approved: false, feedback: feedback.trim() || undefined }, { onSuccess: () => setRejecting(false) })
        }
      >
        <Textarea
          aria-label="What should change"
          placeholder="For example: add system design, and make Go nice-to-have."
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          rows={3}
        />
      </ConfirmDialog>
    </section>
  );
}
