"use client";

import { Ban, Trash2 } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Rubric, RubricKnockout } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { AddButton, Card, inferredRing, Suggested } from "./fields";
import { slug } from "./rubric";

const PLACEHOLDER: Record<string, string> = {
  work_authorization: "Authorized to work in India without sponsorship",
  min_experience: "Leave empty to use the minimum years from Role & basics",
  credentials: "Holds a valid CA / PE / medical licence…",
};

export function KnockoutsTab({ rubric, onChange }: { rubric: Rubric; onChange: (r: Rubric) => void }) {
  const update = (id: string, patch: Partial<RubricKnockout>) =>
    onChange({ ...rubric, knockouts: rubric.knockouts.map((k) => (k.id === id ? { ...k, ...patch, inferred: false } : k)) });
  const remove = (id: string) => onChange({ ...rubric, knockouts: rubric.knockouts.filter((k) => k.id !== id) });
  const add = () => {
    let id = `custom-${slug(`rule-${rubric.knockouts.length + 1}`)}`;
    while (rubric.knockouts.some((k) => k.id === id)) id += "-x";
    onChange({
      ...rubric,
      knockouts: [...rubric.knockouts, { id, label: "Custom rule", rule: "", enabled: true, custom: true, inferred: false }],
    });
  };
  const builtins = rubric.knockouts.filter((k) => !k.custom);
  const custom = rubric.knockouts.filter((k) => k.custom);
  const active = rubric.knockouts.filter((k) => k.enabled).length;

  return (
    <div className="space-y-4">
      <Card
        title="Standard dealbreakers"
        aside={
          <span className={cn("inline-flex items-center gap-1 text-xs", active ? "font-medium text-warning" : "text-muted-foreground")}>
            <Ban className="size-3.5" aria-hidden />
            {active} active
          </span>
        }
      >
        <ul className="divide-y">
          {builtins.map((k) => (
            <KnockoutRow key={k.id} k={k} rubric={rubric} onUpdate={update} />
          ))}
        </ul>
      </Card>

      <Card title="Custom knockouts">
        {custom.length > 0 && (
          <ul className="mb-3 divide-y">
            {custom.map((k) => (
              <KnockoutRow key={k.id} k={k} rubric={rubric} onUpdate={update} onRemove={() => remove(k.id)} />
            ))}
          </ul>
        )}
        <AddButton onClick={add}>Add custom knockout</AddButton>
      </Card>
    </div>
  );
}

function KnockoutRow({
  k,
  rubric,
  onUpdate,
  onRemove,
}: {
  k: RubricKnockout;
  rubric: Rubric;
  onUpdate: (id: string, patch: Partial<RubricKnockout>) => void;
  onRemove?: () => void;
}) {
  const placeholder =
    k.id === "min_experience"
      ? `At least ${rubric.role.experience_min} years of relevant experience`
      : (PLACEHOLDER[k.id] ?? "Describe the rule in plain English");
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <Switch checked={k.enabled} onCheckedChange={(v) => onUpdate(k.id, { enabled: v })} aria-label={`Enable ${k.label}`} className="mt-1" />
      <div className={cn("min-w-0 flex-1 space-y-1.5", !k.enabled && "opacity-60")}>
        <div className="flex items-center gap-2">
          {k.custom ? (
            <Input value={k.label} onChange={(e) => onUpdate(k.id, { label: e.target.value })} className="h-7 max-w-64 font-medium" aria-label="Rule name" />
          ) : (
            <span className="text-sm font-medium">{k.label}</span>
          )}
          <Suggested show={k.inferred} onConfirm={() => onUpdate(k.id, {})} />
          {onRemove && (
            <button type="button" onClick={onRemove} aria-label={`Delete ${k.label}`} className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
        <div className={cn(k.inferred && inferredRing)}>
          <Input value={k.rule} onChange={(e) => onUpdate(k.id, { rule: e.target.value })} placeholder={placeholder} className="h-8" aria-label={`${k.label} rule`} />
        </div>
      </div>
    </li>
  );
}
