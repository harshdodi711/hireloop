import { expect, it } from "vitest";

import type { CandidateEvaluation } from "./api/client";
import { buildVerdict } from "./verdict";

const row = (criterion: string, score: number, must_have = false, weight = 5): CandidateEvaluation => ({
  criterion,
  score,
  must_have,
  weight,
  rationale: "",
  evidence: [],
});

it("calls a required criterion missing by the same line the ranking uses", () => {
  expect(buildVerdict([row("Kafka", 1.5, true)], 1.5)?.text).toBe("Missing required: Kafka.");
  expect(buildVerdict([row("Kafka", 2, true)], 2)?.text).toBe("Meets every required skill.");
});

it("never lets optional gaps push a required one out of the sentence", () => {
  const optional = ["A", "B", "C"].map((n) => row(n, 0, false, 9));
  const text = buildVerdict([...optional, row("Go", 0, true, 1)], 0)?.text;
  expect(text).toBe("Missing required: Go. Little or no evidence for A, B, C.");
});
