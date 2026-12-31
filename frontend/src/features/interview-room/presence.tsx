"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import { cn } from "@/lib/utils";

export type Mood = "idle" | "listening" | "thinking" | "speaking";

/** How the loop moves in each mood: size of the ripple, its speed, and how far the lines part. */
const MOODS: Record<Mood, { wave: number; speed: number; spread: number }> = {
  idle: { wave: 1.6, speed: 0.6, spread: 2 },
  listening: { wave: 2.4, speed: 0.9, spread: 3 },
  thinking: { wave: 4, speed: 3.2, spread: 7 },
  speaking: { wave: 7, speed: 2, spread: 5 },
};

const LINES = [
  { width: 5, opacity: 1, phase: 0 },
  { width: 2.5, opacity: 0.45, phase: 1.7 },
  { width: 1.5, opacity: 0.25, phase: 3.1 },
];
const STEPS = 96;

function loop(time: number, wave: number, spread: number, phase: number): string {
  let d = "";
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * Math.PI * 2;
    const under = 1 + Math.sin(a) ** 2;
    const ripple = Math.sin(a * 5 + time * 2 + phase) * wave + Math.sin(a * 2 - time + phase) * spread * (phase ? 1 : 0.3);
    const x = 160 + ((112 + ripple) * Math.cos(a)) / under;
    const y = 80 + ((118 + ripple * 1.6) * Math.sin(a) * Math.cos(a)) / under;
    d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

export interface PresenceHandle {
  /** A small ripple, one per key pressed: the interviewer visibly follows along. */
  nudge: () => void;
}

/** The interviewer: HireLoop's loop, alive. It listens, thinks and speaks, and never has a face. */
export function Presence({ mood, className, ref }: { mood: Mood; className?: string; ref?: Ref<PresenceHandle> }) {
  const svg = useRef<SVGSVGElement>(null);
  const target = useRef(mood);
  const energy = useRef(0);
  const still = useReducedMotion();

  useEffect(() => {
    target.current = mood;
  }, [mood]);
  useImperativeHandle(ref, () => ({ nudge: () => void (energy.current = Math.min(6, energy.current + 1.6)) }), []);

  useEffect(() => {
    const paths = [...(svg.current?.querySelectorAll("path") ?? [])];
    const now = { ...MOODS[target.current] };
    const draw = (time: number) => paths.forEach((p, i) => p.setAttribute("d", loop(time, now.wave + energy.current, now.spread, LINES[i].phase)));
    draw(0);
    if (still) return;

    let frame = 0;
    let last = performance.now();
    let time = 0;
    const tick = (at: number) => {
      const dt = Math.min(0.05, (at - last) / 1000);
      last = at;
      const to = MOODS[target.current];
      const ease = 1 - Math.exp(-dt * 4);
      now.wave += (to.wave - now.wave) * ease;
      now.speed += (to.speed - now.speed) * ease;
      now.spread += (to.spread - now.spread) * ease;
      energy.current *= Math.exp(-dt * 5);
      time += dt * now.speed;
      draw(time);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [still]);

  return (
    <svg ref={svg} viewBox="0 0 320 160" className={cn("text-ai", className)} fill="none" stroke="currentColor" strokeLinejoin="round" aria-hidden>
      {LINES.map((l) => (
        <path key={l.phase} strokeWidth={l.width} strokeOpacity={l.opacity} />
      ))}
    </svg>
  );
}
