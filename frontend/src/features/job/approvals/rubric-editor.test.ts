import { describe, expect, it } from "vitest";

import type { RubricCriterion } from "@/lib/api/types";

// The editor component is a client component; only the pure validation is imported here.
import { validateRubric } from "./validate-rubric";

const ok: RubricCriterion = { name: "Kafka", description: "event streaming", weight: 8, must_have: true };

describe("validateRubric", () => {
  it("accepts a valid rubric", () => {
    expect(validateRubric([ok])).toBeNull();
  });

  it("rejects an empty rubric, blank names or descriptions, and bad weights", () => {
    expect(validateRubric([])).toMatch(/at least one/i);
    expect(validateRubric([{ ...ok, name: " " }])).toMatch(/name/i);
    expect(validateRubric([{ ...ok, description: "" }])).toMatch(/description/i);
    expect(validateRubric([{ ...ok, weight: 11 }])).toMatch(/between 0 and 10/);
    expect(validateRubric([{ ...ok, weight: -1 }])).toMatch(/between 0 and 10/);
  });

  it("needs at least one criterion that counts", () => {
    expect(validateRubric([{ ...ok, weight: 0 }])).toMatch(/above 0/);
  });
});
