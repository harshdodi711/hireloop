import { describe, expect, it } from "vitest";

import { layoutSwarm } from "./swarm";

const r = 7;

describe("layoutSwarm", () => {
  it("never moves a dot off its score", () => {
    const xs = [10, 200, 11, 12, 90];
    const { dots } = layoutSwarm(xs, (x) => x, r);
    expect(dots.map((d) => d.x)).toEqual([10, 11, 12, 90, 200]);
    dots.forEach((d) => expect(d.x).toBe(d.item));
  });

  it("keeps dots from overlapping, even when many share a score", () => {
    const xs = Array.from({ length: 60 }, (_, i) => 100 + (i % 7) * 3);
    const { dots, height } = layoutSwarm(xs, (x) => x, r);
    for (let i = 0; i < dots.length; i++)
      for (let j = i + 1; j < dots.length; j++)
        expect(Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y)).toBeGreaterThanOrEqual(r * 2);
    dots.forEach((d) => expect(Math.abs(d.y) + r).toBeLessThanOrEqual(height / 2 + 0.001));
  });

  it("leaves a lone dot on the line", () => {
    expect(layoutSwarm([5], (x) => x, r).dots[0].y).toBe(0);
    expect(layoutSwarm([], (x: number) => x, r)).toEqual({ dots: [], height: r * 2 });
  });
});
