import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * The page background: an aurora colour wash and a dot grid, both faded out before the content.
 * It sits behind everything, ignores clicks and is hidden from screen readers.
 */
export function Canvas({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 top-0 h-[28rem] overflow-hidden", className)}>
      <div className="canvas-aurora absolute inset-0" />
      <div className="canvas-dots absolute inset-0" />
    </div>
  );
}

/**
 * Concentric rings with nodes on them, like an orbit. Drawn in white so it works on the violet
 * hero banner. It is placed on the empty right side of the banner and never behind text.
 */
export function OrbitArt({ className }: { className?: string }) {
  const id = useId();
  const nodes = [
    { cx: 232, cy: 62, r: 5, o: 0.95 },
    { cx: 338, cy: 140, r: 4, o: 0.8 },
    { cx: 120, cy: 150, r: 3.5, o: 0.7 },
    { cx: 262, cy: 236, r: 4.5, o: 0.85 },
    { cx: 388, cy: 70, r: 3, o: 0.6 },
  ];
  return (
    <svg
      viewBox="0 0 440 300"
      className={className}
      style={{ maskImage: "linear-gradient(to right, transparent 0%, #000 38%)" }}
      fill="none"
      aria-hidden
    >
      <defs>
        <radialGradient id={`${id}-core`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-ring`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.05" />
        </linearGradient>
      </defs>
      <circle cx="240" cy="150" r="110" fill={`url(#${id}-core)`} />
      {[44, 84, 124, 166].map((r, i) => (
        <circle key={r} cx="240" cy="150" r={r} stroke={`url(#${id}-ring)`} strokeWidth="1" strokeDasharray={i % 2 ? "2 6" : undefined} opacity={1 - i * 0.18} />
      ))}
      <path d="M40 270 L440 30" stroke="#fff" strokeOpacity="0.12" />
      <path d="M90 300 L440 90" stroke="#fff" strokeOpacity="0.08" />
      {nodes.map((n) => (
        <g key={`${n.cx}-${n.cy}`}>
          <circle cx={n.cx} cy={n.cy} r={n.r * 3} fill="#fff" opacity={n.o * 0.12} />
          <circle cx={n.cx} cy={n.cy} r={n.r} fill="#fff" opacity={n.o} />
        </g>
      ))}
      <rect x="214" y="124" width="52" height="52" rx="14" fill="#fff" fillOpacity="0.16" stroke="#fff" strokeOpacity="0.5" />
      <path d="m228 150 8 8 16-17" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A soft glow and a few rings for empty states. */
export function EmptyArt({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 160 110" className={cn("h-24 w-auto", className)} fill="none" aria-hidden>
      <defs>
        <radialGradient id={id} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="var(--primary)" stopOpacity="0.25" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="55" r="52" fill={`url(#${id})`} />
      <circle cx="80" cy="55" r="34" stroke="var(--primary)" strokeOpacity="0.25" strokeDasharray="2 5" />
      <circle cx="80" cy="55" r="48" stroke="var(--primary)" strokeOpacity="0.12" />
      <circle cx="122" cy="34" r="3" fill="var(--primary)" fillOpacity="0.5" />
      <circle cx="40" cy="80" r="2.5" fill="var(--primary)" fillOpacity="0.4" />
    </svg>
  );
}
