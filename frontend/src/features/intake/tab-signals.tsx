"use client";

import { ShieldCheck, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Rubric, RubricFlag } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { Card, Field, inferredRing, NativeSelect, Segmented, Suggested } from "./fields";
import { confirm, isSuggested } from "./rubric";

type FlagKey = "green_flags" | "red_flags";
type Controls = Rubric["controls"];

const SHORTLIST = [5, 10, 15, 20, 25];

export function SignalsTab({
  rubric,
  onChange,
}: {
  rubric: Rubric;
  onChange: (r: Rubric) => void;
}) {
  const c = rubric.controls;
  const setControl = (key: string, patch: Partial<Controls>) => onChange(confirm({ ...rubric, controls: { ...c, ...patch } }, key));
  const pill = (key: string) => ({ suggested: isSuggested(rubric, key), onConfirm: () => onChange(confirm(rubric, key)) });
  const shortlistOptions = SHORTLIST.includes(c.shortlist_size) ? SHORTLIST : [...SHORTLIST, c.shortlist_size].sort((a, b) => a - b);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <FlagList kind="green_flags" rubric={rubric} onChange={onChange} />
        <FlagList kind="red_flags" rubric={rubric} onChange={onChange} />
      </div>

      <Card title="Execution controls">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Shortlist size" htmlFor="shortlist" {...pill("controls.shortlist_size")}>
            <NativeSelect id="shortlist" value={c.shortlist_size} onChange={(e) => setControl("controls.shortlist_size", { shortlist_size: Number(e.target.value) })}>
              {shortlistOptions.map((n) => (
                <option key={n} value={n}>
                  Top {n}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={`Minimum score: ${c.min_score}%`} htmlFor="min-score" hint="Below this, nobody is suggested, even if the shortlist is not full." {...pill("controls.min_score")}>
            <input
              id="min-score"
              type="range"
              min={0}
              max={100}
              step={5}
              value={c.min_score}
              onChange={(e) => setControl("controls.min_score", { min_score: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--primary)]"
            />
          </Field>
          <Field label="Missing info policy" {...pill("controls.missing_info")} hint="When a resume says nothing about a must-pass rule: flag it to ask the candidate, or count it as a fail.">
            <Segmented
              label="Missing info policy"
              value={c.missing_info}
              onChange={(v) => setControl("controls.missing_info", { missing_info: v })}
              options={[
                { value: "clarify", label: "Flag for clarification" },
                { value: "penalize", label: "Penalize" },
              ]}
            />
          </Field>
          <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <ShieldCheck className="size-4 text-success" aria-hidden />
                Hide names from reviewers
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Show candidates as Candidate 01, 02… The AI never sees names either way.</p>
            </div>
            <Switch className="shrink-0" checked={c.blind_redaction} onCheckedChange={(v) => setControl("controls.blind_redaction", { blind_redaction: v })} aria-label="Hide names from reviewers" />
          </div>
        </div>
      </Card>

    </div>
  );
}

function FlagList({ kind, rubric, onChange }: { kind: FlagKey; rubric: Rubric; onChange: (r: Rubric) => void }) {
  const flags = rubric[kind];
  const green = kind === "green_flags";
  const [label, setLabel] = useState("");
  const [detail, setDetail] = useState("");
  const update = (i: number, patch: Partial<RubricFlag>) =>
    onChange({ ...rubric, [kind]: flags.map((f, j) => (j === i ? { ...f, ...patch, inferred: false } : f)) });
  const add = () => {
    if (!label.trim()) return;
    onChange({ ...rubric, [kind]: [...flags, { label: label.trim(), detail: detail.trim(), inferred: false }] });
    setLabel("");
    setDetail("");
  };
  const Icon = green ? ThumbsUp : ThumbsDown;
  return (
    <Card
      title={green ? "Good signs" : "Bad signs"}
      description={green ? "Boosters: raise the Impact & scope score." : "Penalties: lower the Impact & scope score."}
      aside={<Icon className={cn("size-4", green ? "text-success" : "text-destructive")} aria-hidden />}
    >
      {flags.length > 0 ? (
        <ul className="mb-3 space-y-2">
          {flags.map((f, i) => (
            <li key={i} className={cn("rounded-lg border-l-2 bg-muted/30 py-2 pr-2 pl-3", green ? "border-l-success" : "border-l-destructive", f.inferred && inferredRing)}>
              <div className="flex items-center gap-2">
                <Input value={f.label} onChange={(e) => update(i, { label: e.target.value })} className="h-7 border-transparent bg-transparent px-1 font-medium" aria-label="Flag" />
                <Suggested show={f.inferred} onConfirm={() => update(i, {})} />
                <button
                  type="button"
                  aria-label={`Delete ${f.label}`}
                  onClick={() => onChange({ ...rubric, [kind]: flags.filter((_, j) => j !== i) })}
                  className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>
              <Input
                value={f.detail}
                onChange={(e) => update(i, { detail: e.target.value })}
                placeholder="Details (optional)"
                className="h-7 border-transparent bg-transparent px-1 text-xs text-muted-foreground"
                aria-label="Flag details"
              />
            </li>
          ))}
        </ul>
      ) : (
        null
      )}
      <div className="space-y-2 rounded-lg border border-dashed p-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())}
          placeholder={green ? "e.g. Built a 0-to-1 product at a startup" : "e.g. Several jobs under a year"}
          className="h-8"
        />
        <div className="flex flex-wrap gap-2">
          <Input value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Details (optional)" className="h-8 min-w-32 flex-1" />
          <Button type="button" size="sm" variant="outline" onClick={add} disabled={!label.trim()} className="shrink-0 flex-1 whitespace-nowrap">
            Add custom flag
          </Button>
        </div>
      </div>
    </Card>
  );
}

