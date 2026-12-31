"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { EmptyState } from "@/components/hl/page";
import type { CandidateDetail, CandidateEvaluation } from "@/lib/api/client";
import { segmentText, type Quote } from "@/lib/highlight";
import { cn } from "@/lib/utils";

import { byWeight, quoteKey, ScoreList } from "./score-list";

/** A piece of text that scores may quote: a part of the resume, or one interview answer. */
export interface Passage {
  id: string;
  title: string;
  /** Where it is, next to the title: "page 1". */
  where?: string;
  /** Shown above the text and never quoted, such as the question an answer replies to. */
  before?: ReactNode;
  text: string;
}

export const resumePassages = (chunks: CandidateDetail["chunks"]): Passage[] =>
  chunks.map((c) => ({ id: c.id, title: c.section, where: `page ${c.page}`, text: c.text }));

/**
 * Scores beside the text they come from. Opening a score shows its quotes and draws a line from
 * the quote to the passage, so checking a score takes one look.
 */
export function EvidenceBoard({
  evaluations,
  passages,
  wanted,
  nothing,
  title,
  note,
  empty,
}: {
  evaluations: CandidateEvaluation[];
  passages: Passage[];
  /** Criterion to open first. */
  wanted?: string | null;
  /** Said when a score has no quote because there was nothing to quote. */
  nothing: string;
  title: string;
  note?: ReactNode;
  empty: ReactNode;
}) {
  const board = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);

  const sorted = useMemo(() => byWeight(evaluations), [evaluations]);
  const first = sorted.find((e) => e.criterion === wanted) ?? sorted.find((e) => e.evidence.length > 0) ?? sorted[0];
  const [openId, setOpenId] = useState<string | null>(first?.criterion ?? null);
  const [activeKey, setActiveKey] = useState<string | null>(first?.evidence.length ? quoteKey(first.criterion, 0) : null);

  return (
    <div ref={board} className="relative grid grid-cols-1 items-start gap-6 lg:grid-cols-2 lg:gap-16">
      <section aria-label="Scores">
        <div className="mb-2 flex h-8 items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-semibold tracking-tight">Why this score</h2>
          <AiLabel>Scored by AI</AiLabel>
        </div>
        {sorted.length === 0 ? (
          empty
        ) : (
          <ScoreList
            className="surface rounded-lg"
            evaluations={sorted}
            passages={passages}
            nothing={nothing}
            openId={openId}
            activeKey={activeKey}
            onChange={(open, quote) => {
              setOpenId(open);
              setActiveKey(quote);
            }}
          />
        )}
      </section>

      <section aria-label={title} className="lg:sticky lg:top-6">
        <div className="mb-2 flex h-8 items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-semibold tracking-tight">{title}</h2>
          {note && <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{note}</span>}
        </div>
        <div ref={pane} className="surface max-h-[70vh] overflow-y-auto rounded-lg px-6 py-5 lg:max-h-[calc(100dvh-9rem)]">
          <Passages passages={passages} evaluations={evaluations} activeKey={activeKey} pane={pane} />
        </div>
      </section>

      <Beam board={board} pane={pane} activeKey={activeKey} />
    </div>
  );
}

function Passages({
  passages,
  evaluations,
  activeKey,
  pane,
}: {
  passages: Passage[];
  evaluations: CandidateEvaluation[];
  activeKey: string | null;
  pane: RefObject<HTMLDivElement | null>;
}) {
  const quotes = useMemo(() => {
    const map = new Map<string, Quote[]>();
    for (const e of evaluations)
      e.evidence.forEach((ev, i) => map.set(ev.chunk_id, [...(map.get(ev.chunk_id) ?? []), { key: quoteKey(e.criterion, i), text: ev.quote }]));
    return map;
  }, [evaluations]);

  // Bring the passage into view by scrolling this pane only, never the page around it.
  useEffect(() => {
    const box = pane.current;
    const mark = activeKey && markFor(box, activeKey);
    if (!box || !mark) return;
    const top = mark.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: top - box.clientHeight / 2.6, behavior: calm ? "auto" : "smooth" });
  }, [activeKey, pane]);

  if (passages.length === 0) return <EmptyState title="No text" />;
  return (
    <div className="space-y-6">
      {passages.map((p) => (
        <section key={p.id}>
          <h3 className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">
            <span className="inline-block first-letter:uppercase">{p.title}</span>
            {p.where && <span className="text-xs font-normal text-muted-foreground tabular-nums">{p.where}</span>}
          </h3>
          {p.before}
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {segmentText(p.text, quotes.get(p.id) ?? []).map((seg, i) =>
              seg.quoteKeys.length === 0 ? (
                <span key={i}>{seg.text}</span>
              ) : (
                <mark
                  key={i}
                  data-quotes={JSON.stringify(seg.quoteKeys)}
                  className={cn(
                    "rounded-sm px-0.5 text-foreground transition-[background-color,box-shadow] duration-300",
                    activeKey && seg.quoteKeys.includes(activeKey) ? "bg-ai-soft shadow-[0_0_0_2px_var(--ai)]" : "bg-highlight/60",
                  )}
                >
                  {seg.text}
                </mark>
              ),
            )}
          </p>
        </section>
      ))}
    </div>
  );
}

function markFor(pane: HTMLElement | null, key: string): HTMLElement | undefined {
  return [...(pane?.querySelectorAll<HTMLElement>("mark[data-quotes]") ?? [])].find((m) => (JSON.parse(m.dataset.quotes ?? "[]") as string[]).includes(key));
}

/** The line from the open quote to its passage. It follows both ends while either side scrolls. */
function Beam({ board, pane, activeKey }: { board: RefObject<HTMLDivElement | null>; pane: RefObject<HTMLDivElement | null>; activeKey: string | null }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = svg.current;
    if (!el || !activeKey) return;
    const [path, start, end] = [el.querySelector("path")!, ...el.querySelectorAll("circle")] as [SVGPathElement, SVGCircleElement, SVGCircleElement];

    const draw = () => {
      const from = document.getElementById(`from-${activeKey}`);
      const mark = markFor(pane.current, activeKey);
      if (!from || !mark || !board.current || !pane.current) return void (el.style.opacity = "0");
      const origin = board.current.getBoundingClientRect();
      const window_ = pane.current.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = mark.getClientRects()[0];
      // Off screen inside the resume: stop at its edge and fade, instead of pointing at nothing.
      const rawY = b.top + b.height / 2;
      const y1 = Math.min(Math.max(rawY, window_.top + 8), window_.bottom - 8);
      el.style.opacity = rawY === y1 ? "1" : "0.25";
      const p = [a.right - origin.left, a.top + a.height / 2 - origin.top, b.left - origin.left - 3, y1 - origin.top];
      const bend = Math.max(24, (p[2] - p[0]) / 2);
      path.setAttribute("d", `M${p[0]} ${p[1]} C${p[0] + bend} ${p[1]} ${p[2] - bend} ${p[3]} ${p[2]} ${p[3]}`);
      start.setAttribute("cx", `${p[0]}`);
      start.setAttribute("cy", `${p[1]}`);
      end.setAttribute("cx", `${p[2]}`);
      end.setAttribute("cy", `${p[3]}`);
    };

    // Follow the opening row and the scrolling resume for a moment, then only when something moves.
    let frame = 0;
    const until = performance.now() + 1200;
    const follow = () => {
      draw();
      if (performance.now() < until) frame = requestAnimationFrame(follow);
    };
    follow();
    document.addEventListener("scroll", draw, { capture: true, passive: true });
    window.addEventListener("resize", draw);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", draw, { capture: true });
      window.removeEventListener("resize", draw);
    };
  }, [activeKey, board, pane]);

  if (!activeKey) return null;
  return (
    <svg ref={svg} className="pointer-events-none absolute inset-0 z-10 hidden size-full overflow-visible transition-opacity duration-200 lg:block" data-print="hide" aria-hidden>
      <path key={activeKey} pathLength={1} fill="none" stroke="var(--ai)" strokeWidth={2} strokeDasharray={1} className="animate-[draw_0.55s_var(--ease-out-quint)_both]" />
      <circle r={4} fill="var(--ai)" />
      <circle r={4} fill="var(--ai)" />
    </svg>
  );
}
