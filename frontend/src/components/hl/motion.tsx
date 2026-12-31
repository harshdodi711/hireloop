"use client";

import { animate, motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, ViewTransition, type ReactNode } from "react";

import { formatTokens, formatUsd } from "@/lib/format";

/**
 * Motion in HireLoop says something: a page slides in the direction you moved, a candidate's
 * score travels with you from the list to their page, numbers count to their value. The CSS is in
 * globals.css. People who ask their system for less motion get instant changes instead.
 */

/** Tag links with these so the page knows which way you are going. */
export const FORWARD = ["nav-forward"];
export const BACK = ["nav-back"];

const DIRECTION = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page" };

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={DIRECTION} exit={DIRECTION} default="none">
      {children}
    </ViewTransition>
  );
}

/** The same thing on two pages. The name must be used once per page. */
export function Morph({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}

const FORMAT = {
  int: (n: number) => Math.round(n).toLocaleString("en"),
  score: (n: number) => n.toFixed(1),
  tokens: (n: number) => formatTokens(Math.round(n)),
  usd: formatUsd,
};

/** A number that counts from its last value to the new one. */
export function CountUp({
  value,
  as = "int",
  className,
}: {
  value: number;
  as?: keyof typeof FORMAT;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef(0);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = ref.current;
    const from = last.current;
    last.current = value;
    // A background tab does not animate, and must not be left showing a half-counted number.
    if (!el || reduced || document.hidden || from === value) return;
    const show = (n: number) => (el.textContent = FORMAT[as](n));
    show(from);
    const run = animate(from, value, { duration: 0.8, ease: [0.22, 1, 0.36, 1], onUpdate: show });
    return () => {
      run.stop();
      show(value);
    };
  }, [value, as, reduced]);

  return (
    <span ref={ref} className={className}>
      {FORMAT[as](value)}
    </span>
  );
}

/** A block that rises into place. `i` staggers siblings; only the first few wait. */
export function Rise({ i = 0, className, children }: { i?: number; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 8) * 0.05 }}
    >
      {children}
    </motion.div>
  );
}
