import { describe, expect, it } from "vitest";

import { segmentText } from "./highlight";

const marked = (text: string, quotes: { key: string; text: string }[]) =>
  segmentText(text, quotes).filter((s) => s.quoteKeys.length > 0);

describe("segmentText", () => {
  it("returns the text untouched when nothing is cited", () => {
    expect(segmentText("Built Kafka pipelines", [])).toEqual([{ text: "Built Kafka pipelines", quoteKeys: [] }]);
  });

  it("highlights a quote in place and keeps the surrounding text", () => {
    const segs = segmentText("- Built Python services on Kafka.\n- Designed schemas.", [
      { key: "a", text: "Built Python services on Kafka." },
    ]);
    expect(segs.map((s) => s.text).join("")).toBe("- Built Python services on Kafka.\n- Designed schemas.");
    expect(marked("- Built Python services on Kafka.", [{ key: "a", text: "Built Python services on Kafka." }])).toHaveLength(1);
  });

  it("matches like the backend: ignoring case and whitespace differences", () => {
    const text = "Built Kafka\npipelines at scale";
    const hit = marked(text, [{ key: "a", text: "built  kafka pipelines" }]);
    expect(hit).toHaveLength(1);
    expect(hit[0].text).toBe("Built Kafka\npipelines");
  });

  it("treats regex characters in a quote literally", () => {
    const hit = marked("Cut p99 latency (from 2s) by 40%.", [{ key: "a", text: "(from 2s) by 40%." }]);
    expect(hit).toHaveLength(1);
  });

  it("handles overlapping quotes without duplicating text", () => {
    const text = "Designed PostgreSQL schemas for the wallet service.";
    const segs = segmentText(text, [
      { key: "a", text: "Designed PostgreSQL schemas" },
      { key: "b", text: "PostgreSQL schemas for the wallet" },
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(text);
    const both = segs.find((s) => s.quoteKeys.length === 2);
    expect(both?.text).toBe("PostgreSQL schemas");
  });

  it("ignores a quote that is not in the chunk", () => {
    expect(marked("Backend engineer", [{ key: "a", text: "won a Nobel prize" }])).toHaveLength(0);
  });
});
