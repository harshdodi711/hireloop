/**
 * Pure helpers for the intake rubric: weight auto-balance and the pre-flight checks.
 * The checks mirror backend/app/services/rubric_spec.py `validate`, which has the last word.
 */

import type { Rubric, RubricIssue } from "@/lib/api/client";

export type WizardTab = 1 | 2 | 3 | 4;

export const TABS: { n: WizardTab; title: string; hint: string; sections: string[] }[] = [
  { n: 1, title: "Role & basics", hint: "Who you are hiring", sections: ["role"] },
  { n: 2, title: "Hard knockouts", hint: "Pass / fail filters", sections: ["knockouts"] },
  { n: 3, title: "Weighted criteria", hint: "What is scored", sections: ["weights", "must_have", "nice_to_have", "custom_criteria"] },
  { n: 4, title: "Signals & guardrails", hint: "Flags and controls", sections: ["green_flags", "red_flags", "controls"] },
];

export const SENIORITY = ["intern", "junior", "mid", "senior", "staff", "principal", "lead", "manager", "director"] as const;

/** Category + custom weights, in slider order. */
export function weightList(r: Rubric): number[] {
  return [r.weights.technical, r.weights.domain, r.weights.impact, ...r.custom_criteria.map((c) => c.weight)];
}

export function totalWeight(r: Rubric): number {
  return weightList(r).reduce((a, b) => a + b, 0);
}

function withWeights(r: Rubric, list: number[]): Rubric {
  const [technical, domain, impact, ...custom] = list;
  return {
    ...r,
    weights: { technical, domain, impact },
    custom_criteria: r.custom_criteria.map((c, i) => ({ ...c, weight: custom[i] })),
  };
}

/** Round floats to integers that add up exactly to `total` (largest remainder). */
export function largestRemainder(values: number[], total: number): number[] {
  const floors = values.map((v) => Math.floor(v));
  let rest = total - floors.reduce((a, b) => a + b, 0);
  const order = values.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return floors;
}

/**
 * Set one slider and auto-balance the others so the total stays 100%.
 * The others keep their proportions; if they are all zero the remainder is shared evenly.
 */
export function setWeight(r: Rubric, index: number, value: number): Rubric {
  const list = weightList(r);
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const others = list.map((w, i) => (i === index ? 0 : w));
  const room = 100 - v;
  const sum = others.reduce((a, b) => a + b, 0);
  const count = list.length - 1;
  const shares = others.map((w, i) => (i === index ? 0 : sum > 0 ? (w * room) / sum : count > 0 ? room / count : 0));
  const balanced = largestRemainder(shares, count > 0 ? room : 0);
  balanced[index] = count > 0 ? v : 100;
  return withWeights(r, balanced);
}

/** Bring any rubric back to exactly 100% while keeping proportions. */
export function normaliseWeights(r: Rubric): Rubric {
  const list = weightList(r).map((w) => Math.max(0, w));
  const sum = list.reduce((a, b) => a + b, 0);
  if (sum === 100) return withWeights(r, list);
  const base = sum > 0 ? list : list.map((_, i) => (i === 0 ? 1 : 0));
  const baseSum = base.reduce((a, b) => a + b, 0);
  return withWeights(r, largestRemainder(base.map((w) => (w * 100) / baseSum), 100));
}

export interface Check {
  id: "weights" | "criteria" | "logic";
  title: string;
  ok: boolean;
  detail: string;
}

export function validate(r: Rubric): RubricIssue[] {
  const issues: RubricIssue[] = [];
  if (r.role.title.trim().length < 2) issues.push({ code: "title", tab: 1, message: "Give the role a job title." });
  const total = totalWeight(r);
  if (total !== 100 || weightList(r).some((w) => w < 0))
    issues.push({ code: "weights", tab: 3, message: `Category and custom weights add up to ${total}%; they must total 100%.` });
  const defined =
    r.must_have.some((s) => s.verification_criteria.trim()) || r.custom_criteria.some((c) => c.verification_criteria.trim());
  if (!defined)
    issues.push({
      code: "criteria",
      tab: 3,
      message: "Define what counts as real proof for at least one must-have skill or custom criterion.",
    });
  const { experience_min: min, experience_max: max, work_model, locations } = r.role;
  if (max !== null && min > max)
    issues.push({ code: "experience", tab: 1, message: `Minimum experience (${min} yrs) is above the maximum (${max} yrs).` });
  if ((work_model === "hybrid" || work_model === "onsite") && locations.length === 0)
    issues.push({ code: "locations", tab: 1, message: `A ${work_model} role needs at least one allowed location.` });
  return issues;
}

/** The three deterministic checks shown before Deploy. */
export function preflight(r: Rubric): Check[] {
  const issues = validate(r);
  const pick = (...codes: RubricIssue["code"][]) => issues.filter((i) => codes.includes(i.code));
  const w = pick("weights");
  const c = pick("criteria");
  const l = pick("experience", "locations", "title");
  return [
    { id: "weights", title: "Weight integrity", ok: w.length === 0, detail: w[0]?.message ?? `Weights total exactly 100%.` },
    {
      id: "criteria",
      title: "Minimum criteria",
      ok: c.length === 0,
      detail: c[0]?.message ?? "At least one must-have or custom criterion has a proof definition.",
    },
    {
      id: "logic",
      title: "Logical consistency",
      ok: l.length === 0,
      detail: l.map((i) => i.message).join(" ") || "Experience range and locations are consistent.",
    },
  ];
}

export function issuesByTab(r: Rubric): Record<WizardTab, number> {
  const out: Record<WizardTab, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const i of validate(r)) out[i.tab as WizardTab] += 1;
  return out;
}

export const isSuggested = (r: Rubric, key: string) => r.suggested.includes(key);
export const confirm = (r: Rubric, key: string): Rubric =>
  r.suggested.includes(key) ? { ...r, suggested: r.suggested.filter((s) => s !== key) } : r;

/** A cloned rubric starts confirmed, except the title, which HR should check. */
export function fromTemplate(r: Rubric): Rubric {
  const plain = <T extends { inferred: boolean }>(xs: T[]) => xs.map((x) => ({ ...x, inferred: false }));
  return normaliseWeights({
    ...r,
    knockouts: plain(r.knockouts),
    must_have: plain(r.must_have),
    nice_to_have: plain(r.nice_to_have),
    custom_criteria: plain(r.custom_criteria),
    green_flags: plain(r.green_flags),
    red_flags: plain(r.red_flags),
    suggested: ["role.title"],
  });
}

export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "rule";

/** Unreviewed AI assumptions per wizard tab, so HR knows where to look before locking. */
export function suggestionsByTab(r: Rubric): Record<WizardTab, number> {
  const out: Record<WizardTab, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const key of r.suggested) out[key.startsWith("role.") ? 1 : key === "weights" ? 3 : 4] += 1;
  out[2] += r.knockouts.filter((k) => k.inferred).length;
  out[3] += [...r.must_have, ...r.nice_to_have, ...r.custom_criteria].filter((x) => x.inferred).length;
  out[4] += [...r.green_flags, ...r.red_flags].filter((x) => x.inferred).length;
  return out;
}

/** HR accepts every remaining AI assumption as is. */
export function acceptAll(r: Rubric): Rubric {
  const ok = <T extends { inferred: boolean }>(xs: T[]) => xs.map((x) => ({ ...x, inferred: false }));
  return {
    ...r,
    suggested: [],
    knockouts: ok(r.knockouts),
    must_have: ok(r.must_have),
    nice_to_have: ok(r.nice_to_have),
    custom_criteria: ok(r.custom_criteria),
    green_flags: ok(r.green_flags),
    red_flags: ok(r.red_flags),
  };
}

/** An empty rubric with sensible defaults, for HR who fill it in by hand (no AI call). */
export function blankRubric(): Rubric {
  const ko = (id: string, label: string) => ({ id, label, rule: "", enabled: false, custom: false, inferred: false });
  return {
    role: {
      title: "",
      seniority: "mid",
      summary: "",
      experience_min: 0,
      experience_max: null,
      work_model: "remote",
      hybrid_days: null,
      locations: [],
      max_notice_days: null,
      compensation: "",
    },
    knockouts: [
      ko("work_authorization", "Work authorization"),
      ko("min_experience", "Minimum experience"),
      ko("credentials", "Mandatory credentials / licenses"),
    ],
    weights: { technical: 50, domain: 25, impact: 25 },
    must_have: [],
    nice_to_have: [],
    custom_criteria: [],
    green_flags: [],
    red_flags: [],
    controls: { shortlist_size: 10, min_score: 70, blind_redaction: true, missing_info: "clarify" },
    suggested: [],
  };
}
