import { describe, expect, it } from "vitest";

import { blankRubric, normaliseWeights, setWeight, totalWeight, validate } from "./rubric";

// Mirrors backend/tests/unit/test_rubric_spec.py: the wizard checks locally for instant feedback,
// the backend re-checks on deploy, and these cases keep the two in agreement.
describe("rubric validation", () => {
  it("flags a missing title and missing proof definitions on a blank rubric", () => {
    const codes = validate(blankRubric()).map((i) => i.code);
    expect(codes).toEqual(["title", "criteria"]);
  });

  it("flags bad weights and a missing location", () => {
    const r = blankRubric();
    r.role.title = "Backend Engineer";
    r.role.work_model = "onsite";
    r.weights = { technical: 10, domain: 10, impact: 10 };
    r.custom_criteria = [{ name: "X", weight: 0, verification_criteria: "ran it", inferred: false }];
    expect(validate(r).map((i) => i.code).sort()).toEqual(["locations", "weights"]);
  });

  it("normalises and rebalances to exactly 100", () => {
    const r = blankRubric();
    r.weights = { technical: 10, domain: 10, impact: 10 };
    expect(totalWeight(normaliseWeights(r))).toBe(100);
    expect(totalWeight(setWeight(blankRubric(), 0, 70))).toBe(100);
  });
});
