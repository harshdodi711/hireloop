import type { CandidateEvaluation } from "@/lib/api/client";

export interface Verdict {
  /** One or two plain sentences: what stands out, and what is missing. */
  text: string;
  tone: "success" | "warning" | "neutral";
  strengths: CandidateEvaluation[];
  gaps: CandidateEvaluation[];
}

const names = (list: CandidateEvaluation[]) => list.map((e) => e.criterion).join(", ");

/**
 * A short summary worked out from the scores the AI already produced, so it costs nothing extra
 * and can never say more than the numbers do.
 */
export function buildVerdict(evaluations: CandidateEvaluation[], score: number | null): Verdict | null {
  if (evaluations.length === 0) return null;
  const weight = (e: CandidateEvaluation) => e.weight ?? 1;
  const strengths = evaluations
    .filter((e) => e.score >= 4)
    .sort((a, b) => weight(b) * b.score - weight(a) * a.score)
    .slice(0, 3);
  const gaps = evaluations
    .filter((e) => e.score <= 1)
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, 3);
  const requiredGaps = gaps.filter((e) => e.must_have);

  const parts: string[] = [];
  if (requiredGaps.length) parts.push(`Missing required: ${names(requiredGaps)}.`);
  else parts.push("Meets every required skill.");
  if (strengths.length) parts.push(`Strong on ${names(strengths)}.`);
  const optionalGaps = gaps.filter((e) => !e.must_have);
  if (optionalGaps.length) parts.push(`No evidence for ${names(optionalGaps)}.`);

  const tone = requiredGaps.length ? "warning" : score !== null && score >= 3.5 ? "success" : "neutral";
  return { text: parts.join(" "), tone, strengths, gaps };
}
