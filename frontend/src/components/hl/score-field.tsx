"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { FORWARD } from "@/components/hl/motion";
import { useWarm } from "@/lib/api/hooks";
import { formatScore } from "@/lib/format";
import { layoutSwarm } from "@/lib/swarm";
import { cn } from "@/lib/utils";

export interface FieldPoint {
  id: string;
  label: string;
  score: number;
  rank: number | null;
  href: string;
  /** Chosen by a person for interview. */
  chosen: boolean;
  /** Required criteria with too little evidence. */
  gaps: string[];
}

export interface FieldLane {
  /** The job the lane shows. */
  id: string;
  label: string;
  href?: string;
  note?: string;
  points: FieldPoint[];
}

const PAD = 20;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Every candidate as one dot, placed on the 0 to 5 score line. Dots that would overlap stack up,
 * so a thick spot means many people with about that score. They fly in from the left when the page
 * opens, and a dot moves to its new place when a score arrives while you watch.
 */
export function ScoreField({
  lanes,
  highlight,
  radius = 7,
  className,
}: {
  lanes: FieldLane[];
  /** Draw attention to one candidate and quiet the rest. */
  highlight?: string;
  radius?: number;
  className?: string;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<{ point: FieldPoint; x: number; y: number } | null>(null);
  const reduced = useReducedMotion();
  const warm = useWarm();
  const labelled = lanes.length > 1 || !!lanes[0]?.label;

  const placed = useMemo(() => {
    const x = (score: number) => PAD + (Math.max(0, Math.min(5, score)) / 5) * Math.max(0, width - PAD * 2);
    return lanes.map((lane) => ({ ...lane, ...layoutSwarm(lane.points, (p) => x(p.score), radius) }));
  }, [lanes, width, radius]);

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        {/* Hairlines at each whole score, behind every lane. */}
        <div className={cn("pointer-events-none absolute inset-y-0 right-0 left-0", labelled && "sm:left-52")} aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className="absolute inset-y-0 w-px bg-border"
              style={{ left: `calc(${PAD}px + (100% - ${PAD * 2}px) * ${n / 5})` }}
            />
          ))}
        </div>

        {placed.map((lane, laneIndex) => (
          <div key={lane.id} className={cn("relative", labelled && "sm:grid sm:grid-cols-[13rem_1fr]")}>
            {labelled && (
              <div className="flex min-w-0 flex-col justify-center py-2 pr-4">
                {lane.href ? (
                  <Link href={lane.href} transitionTypes={FORWARD} className="truncate text-sm font-medium hover:text-primary">
                    {lane.label}
                  </Link>
                ) : (
                  <span className="truncate text-sm font-medium">{lane.label}</span>
                )}
                {lane.note && <span className="truncate text-xs text-muted-foreground">{lane.note}</span>}
              </div>
            )}
            <div
              ref={laneIndex === 0 ? ref : undefined}
              className="relative"
              style={{ height: Math.max(labelled ? 64 : 72, lane.height + 24) }}
            >
              {width > 0 &&
                lane.dots.map(({ item: p, x, y }, i) => {
                  const dimmed = highlight ? p.id !== highlight : active ? p.id !== active.point.id : false;
                  const big = p.id === highlight || p.id === active?.point.id;
                  return (
                    <motion.div
                      key={p.id}
                      className="absolute top-1/2 left-0"
                      style={{ zIndex: big ? 2 : 1 }}
                      initial={reduced ? false : { x: -10, y: 0, opacity: 0 }}
                      animate={{ x: x - 12, y: y - 12, opacity: 1 }}
                      transition={{
                        type: "spring",
                        stiffness: 90,
                        damping: 15,
                        delay: laneIndex * 0.08 + Math.min(i * 0.014, 0.6),
                        opacity: { duration: 0.2, delay: laneIndex * 0.08 + Math.min(i * 0.014, 0.6) },
                      }}
                    >
                      <Link
                        href={p.href}
                        transitionTypes={FORWARD}
                        aria-label={`${p.label}: ${formatScore(p.score)} out of 5${p.chosen ? ", shortlisted" : ""}${p.gaps.length ? `, missing ${p.gaps.join(", ")}` : ""}`}
                        onPointerEnter={() => {
                          setActive({ point: p, x, y });
                          warm(lane.id, p.id);
                        }}
                        onPointerLeave={() => setActive(null)}
                        onFocus={() => {
                          setActive({ point: p, x, y });
                          warm(lane.id, p.id);
                        }}
                        onBlur={() => setActive(null)}
                        className="flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          className={cn(
                            "rounded-full border-2 transition-[transform,opacity] duration-200",
                            p.chosen ? "border-success" : "border-primary",
                            p.gaps.length ? "bg-card" : p.chosen ? "bg-success" : "bg-primary",
                            big && "scale-150",
                            dimmed && "opacity-30",
                          )}
                          style={{ width: radius * 2 - 2, height: radius * 2 - 2 }}
                        />
                      </Link>
                    </motion.div>
                  );
                })}
              {active && lane.points.some((p) => p.id === active.point.id) && (
                <div
                  className="pointer-events-none absolute z-10 w-max max-w-64 rounded-md bg-foreground px-3 py-2 text-xs text-background shadow-lg"
                  style={{
                    left: Math.min(Math.max(active.x, 110), Math.max(110, width - 110)),
                    top: `calc(50% + ${active.y - 18}px)`,
                    transform: "translate(-50%, -100%)",
                  }}
                  aria-hidden
                >
                  <span className="text-sm font-semibold tabular-nums">{formatScore(active.point.score)}</span>{" "}
                  {active.point.label}
                  <span className="block opacity-75">
                    {active.point.rank ? `Ranked #${active.point.rank}` : "Not ranked"}
                    {active.point.chosen && " · shortlisted"}
                  </span>
                  {active.point.gaps.length > 0 && <span className="block opacity-75">Missing: {active.point.gaps.join(", ")}</span>}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className={cn("relative h-5 text-2xs text-muted-foreground", labelled && "sm:ml-52")} aria-hidden>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className="absolute top-1 -translate-x-1/2 tabular-nums"
            style={{ left: `calc(${PAD}px + (100% - ${PAD * 2}px) * ${n / 5})` }}
          >
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

/** What the three kinds of dot mean. */
export function FieldLegend({ className }: { className?: string }) {
  const dot = "inline-block size-2.5 rounded-full border-2";
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      <li className="flex items-center gap-1.5">
        <span className={cn(dot, "border-primary bg-primary")} aria-hidden /> Meets every requirement
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn(dot, "border-primary")} aria-hidden /> Misses a requirement
      </li>
      <li className="flex items-center gap-1.5">
        <span className={cn(dot, "border-success bg-success")} aria-hidden /> Shortlisted by you
      </li>
    </ul>
  );
}
