import { describe, expect, it } from "vitest";

import { scaleOf, tally } from "./metrics";

describe("scaleOf", () => {
  it("puts an at-least target on a 0 to 1 track", () => {
    expect(scaleOf({ value: 0.9, target: "≥ 0.85" })).toEqual({ value: 0.9, target: 0.85, direction: "min" });
  });

  it("reads percent targets whether the value is stored as 0.97 or 97", () => {
    expect(scaleOf({ value: 97, target: "≥ 95%" })?.value).toBeCloseTo(0.97);
    expect(scaleOf({ value: 0.97, target: "≥ 95%" })?.value).toBeCloseTo(0.97);
  });

  it("keeps an at-most target in the middle, so a miss is always to its right", () => {
    expect(scaleOf({ value: 0.1, target: "≤ 0.30" })?.target).toBeCloseTo(0.5);
    const miss = scaleOf({ value: 1.2, target: "≤ 0.30" })!;
    expect(miss.value).toBe(1);
    expect(miss.target).toBeCloseTo(0.25);
  });

  it("draws nothing for a plain target or an unmeasured value", () => {
    expect(scaleOf({ value: 0, target: "0" })).toBeNull();
    expect(scaleOf({ value: null, target: "≥ 0.85" })).toBeNull();
  });
});

it("counts only what was measured", () => {
  const metric = (passed: boolean | null) => ({ id: "x", name: "x", description: "", value: 1, display: "", target: "", detail: "", passed });
  const t = tally({ metrics: [metric(true), metric(false), metric(null)] });
  expect([t.passed, t.measured, t.missed.length]).toEqual([1, 2, 1]);
});
