/**
 * Beeswarm layout: each dot keeps its exact x (the score) and moves up or down only as far as it
 * must to avoid touching a dot already placed. Pure, so it is easy to test.
 */

export interface Dot<T> {
  item: T;
  x: number;
  /** Distance from the middle line. Negative is up. */
  y: number;
}

export function layoutSwarm<T>(items: T[], xOf: (item: T) => number, radius: number): { dots: Dot<T>[]; height: number } {
  const gap = radius * 2 + 1.5;
  const dots: Dot<T>[] = [];
  for (const item of [...items].sort((a, b) => xOf(a) - xOf(b))) {
    const x = xOf(item);
    const near = dots.filter((d) => Math.abs(d.x - x) < gap);
    // Each neighbour blocks a range of heights; the best free spot is 0 or the edge of a range.
    const blocked = near.map((d) => {
      const reach = Math.sqrt(gap * gap - (d.x - x) ** 2);
      return [d.y - reach, d.y + reach] as const;
    });
    const y =
      [0, ...blocked.flat()]
        .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)
        .find((c) => blocked.every(([lo, hi]) => c <= lo + 1e-6 || c >= hi - 1e-6)) ?? 0;
    dots.push({ item, x, y });
  }
  const reach = Math.max(0, ...dots.map((d) => Math.abs(d.y)));
  return { dots, height: (reach + radius) * 2 };
}
