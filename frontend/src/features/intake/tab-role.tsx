"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Rubric } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { Card, Field, FieldError, inferredRing, NativeSelect, NumberField, Segmented, TagInput } from "./fields";
import { confirm, isSuggested, SENIORITY } from "./rubric";

type Role = Rubric["role"];

export function RoleTab({ rubric, onChange }: { rubric: Rubric; onChange: (r: Rubric) => void }) {
  const role = rubric.role;
  /** Editing a field accepts it: the AI-suggested marker goes away. */
  const set = (key: string, patch: Partial<Role>) => onChange(confirm({ ...rubric, role: { ...role, ...patch } }, key));
  const pill = (key: string) => ({ suggested: isSuggested(rubric, key), onConfirm: () => onChange(confirm(rubric, key)) });
  const expSuggested = isSuggested(rubric, "role.experience");
  const badRange = role.experience_max !== null && role.experience_min > role.experience_max;
  const needsLocation = role.work_model !== "remote";
  const noTitle = role.title.trim().length < 2;

  return (
    <div className="space-y-4">
      <Card title="Role">
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Job title" htmlFor="role-title" {...pill("role.title")}>
            <Input
              id="role-title"
              className="h-9"
              value={role.title}
              onChange={(e) => set("role.title", { title: e.target.value })}
              placeholder="Senior Full-Stack Engineer"
              aria-invalid={noTitle || undefined}
            />
            {noTitle && <FieldError>Add a job title.</FieldError>}
          </Field>
          <Field label="Seniority" htmlFor="role-seniority" {...pill("role.seniority")}>
            <NativeSelect id="role-seniority" value={role.seniority} onChange={(e) => set("role.seniority", { seniority: e.target.value as Role["seniority"] })}>
              {SENIORITY.map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </NativeSelect>
          </Field>

          <div className="sm:col-span-2">
            <Field label="Experience (years)" htmlFor="exp-min" {...pill("role.experience")}>
              <div className="flex items-center gap-2">
                <div className="w-24">
                  <NumberField id="exp-min" value={role.experience_min} max={40} onChange={(v) => set("role.experience", { experience_min: v ?? 0 })} />
                </div>
                <span className="text-sm text-muted-foreground">to</span>
                <div className={cn("w-24", expSuggested && inferredRing)}>
                  <NumberField
                    id="exp-max"
                    nullable
                    value={role.experience_max}
                    max={50}
                    placeholder="No max"
                    onChange={(v) => set("role.experience", { experience_max: v })}
                  />
                </div>
                <span className="text-sm text-muted-foreground">years</span>
              </div>
            </Field>
            {badRange && <FieldError>Minimum is above the maximum.</FieldError>}
          </div>

          <Field label="Summary" htmlFor="role-summary" hint="Used to judge domain experience." className="sm:col-span-2">
            <Textarea
              id="role-summary"
              rows={3}
              value={role.summary}
              onChange={(e) => set("role.summary", { summary: e.target.value })}
              placeholder="One or two lines on the team, product and what this person will own."
            />
          </Field>
        </div>
      </Card>

      <Card title="Where and when">
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <div className="flex flex-wrap items-end gap-4 sm:col-span-2">
            <Field label="Work model" {...pill("role.work_model")}>
              <Segmented
                label="Work model"
                value={role.work_model}
                onChange={(v) => set("role.work_model", { work_model: v, hybrid_days: v === "hybrid" ? (role.hybrid_days ?? 3) : null })}
                options={[
                  { value: "remote", label: "Remote" },
                  { value: "hybrid", label: "Hybrid" },
                  { value: "onsite", label: "Onsite" },
                ]}
              />
            </Field>
            {role.work_model === "hybrid" && (
              <div className="w-36">
                <Field label="Office days / week" htmlFor="hybrid-days">
                  <NumberField id="hybrid-days" value={role.hybrid_days} min={1} max={5} onChange={(v) => set("role.work_model", { hybrid_days: v })} />
                </Field>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <Field
              label="Locations"
              htmlFor="locations"
              hint={needsLocation ? "Required for hybrid and onsite roles." : "Optional for remote roles, e.g. a country or time zone."}
              {...pill("role.locations")}
            >
              <TagInput id="locations" values={role.locations} onChange={(v) => set("role.locations", { locations: v })} placeholder="Type a city and press Enter" />
            </Field>
            {needsLocation && role.locations.length === 0 && <FieldError>A {role.work_model} role needs at least one location.</FieldError>}
          </div>

          <Field label="Max notice (days)" htmlFor="notice" {...pill("role.max_notice_days")}>
            <NumberField id="notice" nullable value={role.max_notice_days} placeholder="Any" onChange={(v) => set("role.max_notice_days", { max_notice_days: v })} />
          </Field>
          <Field label="Compensation" htmlFor="comp" hint="Optional. Never shown to the scoring model." {...pill("role.compensation")}>
            <Input id="comp" className="h-9" value={role.compensation} onChange={(e) => set("role.compensation", { compensation: e.target.value })} placeholder="e.g. ₹35–45 LPA" />
          </Field>
        </div>
      </Card>
    </div>
  );
}
