"use client";

import { Check, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Rubric, RubricCustomCriterion, RubricSkill } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { AddButton, Card, Field, FieldError, inferredRing, Segmented, Suggested, TagInput } from "./fields";
import { confirm, isSuggested, setWeight, totalWeight, weightList } from "./rubric";

type ListKey = "must_have" | "nice_to_have";

const CATEGORIES = [
  { label: "Technical skills", hint: "Shared by the skills below; must-haves count double." },
  { label: "Domain experience", hint: "Same problem space as this role." },
  { label: "Impact & scope", hint: "Ownership, scale, outcomes. Good and bad signs adjust this." },
];

export function CriteriaTab({ rubric, onChange }: { rubric: Rubric; onChange: (r: Rubric) => void }) {
  const [editing, setEditing] = useState<{ list: ListKey; index: number } | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const total = totalWeight(rubric);
  const weights = weightList(rubric);
  const hasProof = [...rubric.must_have, ...rubric.custom_criteria].some((x) => x.verification_criteria.trim());
  const slide = (i: number, v: number) => onChange(confirm(setWeight(rubric, i, v), "weights"));

  const addSkill = (list: ListKey, name: string) => {
    const n = name.trim();
    if (!n || [...rubric.must_have, ...rubric.nice_to_have].some((s) => s.name.toLowerCase() === n.toLowerCase())) return;
    onChange({ ...rubric, [list]: [...rubric[list], { name: n, equivalents: [], verification_criteria: "", inferred: false }] });
  };

  return (
    <div className="space-y-4">
      <Card
        title="Category weights"
        description="Drag any slider; the others rebalance to keep 100%."
        aside={
          <div className="flex items-center gap-2">
            <Suggested show={isSuggested(rubric, "weights")} onConfirm={() => onChange(confirm(rubric, "weights"))} />
            <span
              className={cn(
                "num inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold",
                total === 100 ? "bg-success-soft text-success" : "bg-destructive/10 text-destructive",
              )}
            >
              {total === 100 && <Check className="size-3" aria-hidden />}
              {total}%
            </span>
          </div>
        }
      >
        <div className="space-y-4">
          {CATEGORIES.map((c, i) => (
            <WeightSlider key={c.label} label={c.label} hint={c.hint} value={weights[i]} onChange={(v) => slide(i, v)} />
          ))}
          {rubric.custom_criteria.map((c, i) => (
            <WeightSlider key={`custom-${i}`} label={c.name || "Custom criterion"} hint="Custom criterion" value={weights[3 + i]} custom onChange={(v) => slide(3 + i, v)} />
          ))}
        </div>
        <BarPreview rubric={rubric} />
        {total !== 100 && <FieldError>Weights add up to {total}%. Drag a slider until they total 100%.</FieldError>}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {(["must_have", "nice_to_have"] as const).map((list) => (
          <Card
            key={list}
            title={list === "must_have" ? "Must-have skills" : "Nice-to-have skills"}
            description={list === "must_have" ? "True Day-1 requirements. Missing one is a gap." : "Boosts the score, never blocks."}
          >
            <SkillChips skills={rubric[list]} must={list === "must_have"} onOpen={(index) => setEditing({ list, index })} />
            <AddInline placeholder="Add a skill and press Enter" onAdd={(name) => addSkill(list, name)} />
            {list === "must_have" && !hasProof && (
              <FieldError>
                {rubric.must_have.length
                  ? "Click a skill and add its proof criteria, or add a custom criterion with one."
                  : "Add at least one must-have skill with proof criteria, or a custom criterion with one."}
              </FieldError>
            )}
          </Card>
        ))}
      </div>

      <Card
        title="Custom criteria"
        description='Your own scored dimensions, e.g. "System architecture ownership — 15%".'
      >
        {rubric.custom_criteria.length > 0 && (
          <ul className="mb-3 space-y-3">
            {rubric.custom_criteria.map((c, i) => (
              <CustomRow
                key={i}
                c={c}
                onChange={(patch) =>
                  onChange({ ...rubric, custom_criteria: rubric.custom_criteria.map((x, j) => (j === i ? { ...x, ...patch, inferred: false } : x)) })
                }
                onRemove={() => {
                  const next = { ...rubric, custom_criteria: rubric.custom_criteria.filter((_, j) => j !== i) };
                  // Give the freed weight back to the categories.
                  onChange(setWeight(next, 0, next.weights.technical + c.weight));
                }}
              />
            ))}
          </ul>
        )}
        <AddButton onClick={() => setCustomOpen(true)}>Add custom criterion</AddButton>
      </Card>

      {editing && (
        <SkillDialog
          skill={rubric[editing.list][editing.index]}
          list={editing.list}
          onClose={() => setEditing(null)}
          onSave={(skill, list) => {
            const without = { ...rubric, [editing.list]: rubric[editing.list].filter((_, j) => j !== editing.index) };
            const target = list === editing.list ? rubric[list].map((s, j) => (j === editing.index ? skill : s)) : [...without[list], skill];
            onChange({ ...without, [list]: target });
            setEditing(null);
          }}
          onDelete={() => {
            onChange({ ...rubric, [editing.list]: rubric[editing.list].filter((_, j) => j !== editing.index) });
            setEditing(null);
          }}
        />
      )}
      <CustomDialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onAdd={(c) => {
          const next = { ...rubric, custom_criteria: [...rubric.custom_criteria, { ...c, weight: 0 }] };
          onChange(setWeight(next, 3 + next.custom_criteria.length - 1, c.weight));
          setCustomOpen(false);
        }}
      />
    </div>
  );
}

function WeightSlider({
  label,
  hint,
  value,
  custom,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  custom?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,11rem)_1fr_3.5rem] items-center gap-3" title={hint}>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">
          {label}
          {custom && <span className="ml-1.5 rounded bg-muted px-1 text-2xs font-normal text-muted-foreground">custom</span>}
        </p>
        
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        aria-label={`${label} weight`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--primary)]"
      />
      <span className="num text-right text-sm font-semibold">{value}%</span>
    </div>
  );
}

/** How much each criterion counts, biggest first. One hue: the length says how much. */
export function BarPreview({ rubric }: { rubric: Rubric }) {
  const names = ["Technical", "Domain", "Impact", ...rubric.custom_criteria.map((c) => c.name)];
  const rows = weightList(rubric)
    .map((value, i) => ({ name: names[i], value, id: i }))
    .filter((r) => r.value > 0)
    .sort((x, y) => y.value - x.value);
  const peak = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="mt-5 space-y-2" aria-label="How much each criterion counts">
      {rows.map((r) => (
        <li key={r.id} className="grid grid-cols-[minmax(0,14rem)_1fr_2.5rem] items-center gap-3 text-sm">
          <span className="truncate" title={r.name}>
            {r.name}
          </span>
          <span className="h-2">
            <span className="block h-full rounded-r bg-primary transition-[width] duration-300" style={{ width: `${(r.value / peak) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{r.value}%</span>
        </li>
      ))}
    </ul>
  );
}

function SkillChips({ skills, must, onOpen }: { skills: RubricSkill[]; must: boolean; onOpen: (i: number) => void }) {
  if (skills.length === 0) return null;
  return (
    <ul className="mb-3 flex flex-wrap gap-1.5">
      {skills.map((s, i) => (
        <li key={s.name}>
          <button
            type="button"
            onClick={() => onOpen(i)}
            title="Edit equivalents and proof criteria"
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors hover:border-primary/50 hover:bg-accent",
              must ? "border-primary/30 bg-primary/5" : "bg-background",
              s.inferred && "border-dashed border-ai-border",
            )}
          >
            {s.inferred && <Sparkles className="size-3 text-ai" aria-label="Suggested" />}
            {s.name}
            {s.equivalents.length > 0 && <span className="text-muted-foreground">+{s.equivalents.length}</span>}
            {!s.verification_criteria.trim() && <span className="size-1.5 rounded-full bg-warning" title="No proof criteria yet" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddInline({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState("");
  return (
    <div className="flex gap-2">
      <Input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onAdd(v);
            setV("");
          }
        }}
        placeholder={placeholder}
        className="h-8"
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          onAdd(v);
          setV("");
        }}
        disabled={!v.trim()}
      >
        <Plus data-icon="inline-start" />
        Add
      </Button>
    </div>
  );
}

function CustomRow({
  c,
  onChange,
  onRemove,
}: {
  c: RubricCustomCriterion;
  onChange: (patch: Partial<RubricCustomCriterion>) => void;
  onRemove: () => void;
}) {
  return (
    <li className={cn("rounded-lg border p-3", c.inferred && inferredRing)}>
      <div className="mb-2 flex items-center gap-2">
        <Input value={c.name} onChange={(e) => onChange({ name: e.target.value })} className="h-8 font-medium" aria-label="Criterion name" />
        <span className="num shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-semibold">{c.weight}%</span>
        <Suggested show={c.inferred} onConfirm={() => onChange({})} />
        <button type="button" onClick={onRemove} aria-label={`Delete ${c.name}`} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive">
          <Trash2 className="size-3.5" aria-hidden />
        </button>
      </div>
      <Textarea
        rows={2}
        value={c.verification_criteria}
        onChange={(e) => onChange({ verification_criteria: e.target.value })}
        placeholder="What counts as real proof on a resume?"
        aria-label={`${c.name} proof definition`}
      />
    </li>
  );
}

function SkillDialog({
  skill,
  list,
  onClose,
  onSave,
  onDelete,
}: {
  skill: RubricSkill;
  list: ListKey;
  onClose: () => void;
  onSave: (s: RubricSkill, list: ListKey) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState<RubricSkill>(skill);
  const [where, setWhere] = useState<ListKey>(list);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit skill</DialogTitle>
          <DialogDescription>Tell the screener what else counts and what real experience looks like.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Skill" htmlFor="skill-name">
            <Input id="skill-name" className="h-9" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          <Field label="Priority">
            <Segmented
              label="Priority"
              value={where}
              onChange={setWhere}
              options={[
                { value: "must_have", label: "Must-have" },
                { value: "nice_to_have", label: "Nice-to-have" },
              ]}
            />
          </Field>
          <Field label="Semantic equivalents" htmlFor="skill-eq" hint="Other names that count as the same skill, e.g. AWS → GCP, Azure.">
            <TagInput id="skill-eq" values={draft.equivalents} onChange={(v) => setDraft({ ...draft, equivalents: v })} placeholder="Type and press Enter" />
          </Field>
          <Field label="Proof criteria" htmlFor="skill-proof" hint="What separates real execution from keyword stuffing.">
            <Textarea
              id="skill-proof"
              rows={3}
              value={draft.verification_criteria}
              onChange={(e) => setDraft({ ...draft, verification_criteria: e.target.value })}
              placeholder="Shipped a production service using it, with scale or ownership described."
            />
          </Field>
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" className="text-destructive" onClick={onDelete}>
            <Trash2 data-icon="inline-start" />
            Remove
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => onSave({ ...draft, name: draft.name.trim() || skill.name, inferred: false }, where)}>Save</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CustomDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (c: RubricCustomCriterion) => void;
}) {
  const [name, setName] = useState("");
  const [weight, setWeightValue] = useState(15);
  const [proof, setProof] = useState("");
  const reset = () => {
    setName("");
    setWeightValue(15);
    setProof("");
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add custom criterion</DialogTitle>
          <DialogDescription>A scored dimension with its own weight. The categories give up weight to make room.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Name" htmlFor="cc-name">
            <Input id="cc-name" className="h-9" value={name} onChange={(e) => setName(e.target.value)} placeholder="System architecture ownership" />
          </Field>
          <Field label={`Weight: ${weight}%`} htmlFor="cc-weight">
            <input
              id="cc-weight"
              type="range"
              min={1}
              max={60}
              value={weight}
              onChange={(e) => setWeightValue(Number(e.target.value))}
              className="w-full accent-[var(--primary)]"
            />
          </Field>
          <Field label="Proof definition" htmlFor="cc-proof" hint="What a resume must show to score well here.">
            <Textarea id="cc-proof" rows={3} value={proof} onChange={(e) => setProof(e.target.value)} placeholder="Designed and owned the architecture of a system used in production…" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={name.trim().length < 2 || !proof.trim()}
            onClick={() => {
              onAdd({ name: name.trim(), weight, verification_criteria: proof.trim(), inferred: false });
              reset();
            }}
          >
            Add criterion
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
