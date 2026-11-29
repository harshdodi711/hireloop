/**
 * Find the cited quotes inside a chunk of resume text, so the UI can highlight them in place.
 * The backend only keeps a quote if it appears in its chunk ignoring case and whitespace, so
 * the same rule is used here.
 */

export interface Quote {
  key: string; // unique id for the highlight (used to scroll to it)
  text: string;
}

export interface Segment {
  text: string;
  quoteKeys: string[]; // empty for plain text
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function quoteRegex(quote: string): RegExp | null {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return new RegExp(words.map(escapeRe).join("\\s+"), "i");
}

export function segmentText(text: string, quotes: Quote[]): Segment[] {
  // Collect every match, then merge overlaps so nothing is highlighted twice.
  const spans: { start: number; end: number; key: string }[] = [];
  for (const q of quotes) {
    const re = quoteRegex(q.text);
    const m = re?.exec(text);
    if (m) spans.push({ start: m.index, end: m.index + m[0].length, key: q.key });
  }
  if (spans.length === 0) return [{ text, quoteKeys: [] }];
  spans.sort((a, b) => a.start - b.start || b.end - a.end);

  // Boundaries split the text into pieces; each piece knows which quotes cover it.
  const cuts = [...new Set([0, text.length, ...spans.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const [from, to] = [cuts[i], cuts[i + 1]];
    segments.push({
      text: text.slice(from, to),
      quoteKeys: spans.filter((s) => s.start <= from && s.end >= to).map((s) => s.key),
    });
  }
  return segments;
}
