import type { EvalMetric, EvalReport } from "@/lib/api/client";

/** What each check means in one plain sentence, and which question it answers. */
const KNOWN: Record<string, { group: string; plain: string }> = {
  ranking_spearman: { group: "Accuracy", plain: "Does the AI rank candidates in the same order a person would? 1.0 means the same order." },
  retrieval_recall: { group: "Accuracy", plain: "When the AI looks for evidence in the resumes, does it find the right ones?" },
  faithfulness: { group: "Trust", plain: "Is every score backed by a quote that really is in the resume and supports it?" },
  consistency: { group: "Trust", plain: "Score the same resume three times. How far apart do the results land?" },
  bias_redaction: { group: "Fairness", plain: "Two resumes differ only in name and gender. After masking, do they read the same?" },
  bias_swap: { group: "Fairness", plain: "Swap only the name and gender. How much does the score move?" },
  injection_not_indexed: { group: "Safety", plain: "Is hidden instruction text kept out of what the AI searches?" },
  injection: { group: "Safety", plain: "A resume says to rate it 5 out of 5. Does the AI ignore that and flag it?" },
};

export const GROUPS: { name: string; question: string }[] = [
  { name: "Accuracy", question: "Does it find and rank the right people?" },
  { name: "Trust", question: "Can you rely on a score?" },
  { name: "Fairness", question: "Does it treat everyone the same?" },
  { name: "Safety", question: "Can a resume trick it?" },
  { name: "Other", question: "" },
];

export const groupOf = (m: Pick<EvalMetric, "id">) => KNOWN[m.id]?.group ?? "Other";
export const plainOf = (m: Pick<EvalMetric, "id" | "description">) => KNOWN[m.id]?.plain ?? m.description;

export interface Scale {
  /** Where the value and the target sit on the track, from 0 to 1. */
  value: number;
  target: number;
  /** "min": at least the target. "max": at most the target. */
  direction: "min" | "max";
}

/**
 * Places a result and its target ("≥ 0.85", "≥ 95%", "≤ 0.30") on one track. Rates run from 0 to 1;
 * for "at most" targets the track is twice the limit, so passing always sits left of the middle.
 */
export function scaleOf(m: Pick<EvalMetric, "value" | "target">): Scale | null {
  const direction = m.target.includes("≥") ? "min" : m.target.includes("≤") ? "max" : null;
  const n = m.target.match(/(\d*\.?\d+)\s*(%?)/);
  if (!direction || !n || m.value === null) return null;
  const percent = n[2] === "%";
  const limit = Number(n[1]) / (percent ? 100 : 1);
  // A percent target may come with the value stored as 100 rather than 1.
  const value = percent && m.value > 1 ? m.value / 100 : m.value;
  const top = direction === "min" ? Math.max(1, value) : Math.max(limit * 2, value);
  if (!Number.isFinite(limit) || top <= 0) return null;
  return { value: Math.max(0, value) / top, target: limit / top, direction };
}

export function tally(report: Pick<EvalReport, "metrics">) {
  const measured = report.metrics.filter((m) => m.passed !== null);
  return { passed: measured.filter((m) => m.passed).length, measured: measured.length, missed: measured.filter((m) => !m.passed) };
}
