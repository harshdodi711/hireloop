import { FileText, GitBranch, Mail, ScanSearch, ShieldCheck, Star, type LucideIcon } from "lucide-react";
import { Fragment } from "react";

import { cn } from "@/lib/utils";

/**
 * Floating resume card with a match badge and a short checklist, circled by an orbit line.
 * Used on first-run and empty screens. Colours come from the theme tokens so it follows dark mode.
 */
export function HeroIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 250" className={cn("h-auto w-full", className)} fill="none" role="img" aria-label="A resume scored 92 out of 100 with evidence">
      <ellipse cx="180" cy="130" rx="168" ry="52" stroke="var(--ai-border)" strokeWidth="1.5" strokeDasharray="3 6" transform="rotate(-12 180 130)" />
      <ellipse cx="180" cy="132" rx="140" ry="40" stroke="var(--primary)" strokeOpacity="0.35" strokeWidth="1.5" transform="rotate(-12 180 132)" />

      {/* resume card, tilted */}
      <g transform="rotate(-6 120 130)">
        <rect x="56" y="52" width="126" height="156" rx="12" fill="var(--card)" stroke="var(--border)" />
        <circle cx="86" cy="86" r="14" fill="var(--ai-soft)" />
        <circle cx="86" cy="82" r="5" fill="var(--primary)" fillOpacity="0.6" />
        <path d="M76 96a10 8 0 0 1 20 0" fill="var(--primary)" fillOpacity="0.6" />
        <rect x="108" y="76" width="56" height="6" rx="3" fill="var(--muted-foreground)" fillOpacity="0.35" />
        <rect x="108" y="90" width="38" height="5" rx="2.5" fill="var(--muted-foreground)" fillOpacity="0.2" />
        {[116, 132, 148, 164, 180].map((y, i) => (
          <rect key={y} x="72" y={y} width={i % 2 ? 78 : 94} height="5" rx="2.5" fill="var(--muted-foreground)" fillOpacity="0.2" />
        ))}
        <rect x="72" y="148" width="94" height="5" rx="2.5" fill="var(--highlight)" />
      </g>

      {/* score badge */}
      <g transform="rotate(5 250 80)">
        <rect x="190" y="40" width="130" height="62" rx="12" fill="var(--primary)" />
        <circle cx="216" cy="71" r="13" fill="var(--primary-foreground)" fillOpacity="0.2" />
        <path d="m210 71 4.5 4.5L223 66" stroke="var(--primary-foreground)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <text x="238" y="70" fontSize="22" fontWeight="700" fill="var(--primary-foreground)" fontFamily="var(--font-geist-mono), monospace">92/100</text>
        <text x="238" y="88" fontSize="10" fill="var(--primary-foreground)" fillOpacity="0.85">with evidence</text>
      </g>

      {/* checklist */}
      <g transform="rotate(4 250 160)">
        <rect x="196" y="116" width="124" height="94" rx="12" fill="var(--card)" stroke="var(--border)" />
        {["Resume match", "GitHub activity", "Skills verified"].map((t, i) => (
          <g key={t} transform={`translate(0 ${i * 26})`}>
            <rect x="208" y="130" width="14" height="14" rx="4" fill="var(--success)" />
            <path d="m211 137 3 3 5-6" stroke="var(--card)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <text x="230" y="141" fontSize="11" fontWeight="500" fill="var(--foreground)">{t}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

const STEPS: { label: string; hint: string; icon: LucideIcon; ai: boolean }[] = [
  { label: "Rubric", hint: "criteria", icon: FileText, ai: true },
  { label: "Screening", hint: "scores", icon: ScanSearch, ai: true },
  { label: "Critic", hint: "checks quotes", icon: ShieldCheck, ai: true },
  { label: "GitHub", hint: "real work", icon: GitBranch, ai: true },
  { label: "Shortlist", hint: "you decide", icon: Star, ai: false },
  { label: "Emails", hint: "you approve", icon: Mail, ai: false },
];

/** The agents that work on every job, in order. Violet tiles are the AI; amber tiles are your decisions. */
export function AgentPipeline({ className }: { className?: string }) {
  return (
    <div className={cn("surface rounded-xl p-4 sm:p-5", className)}>
      <ol className="flex flex-wrap items-center justify-between gap-y-4">
        {STEPS.map(({ label, hint, icon: Icon, ai }, i) => (
          <Fragment key={label}>
            <li className="flex w-24 flex-col items-center text-center">
              <span
                className={cn(
                  "flex size-12 items-center justify-center rounded-xl border shadow-sm",
                  ai ? "border-ai-border bg-ai-soft text-ai" : "border-warning/40 bg-warning-soft text-warning",
                )}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="mt-2 text-xs font-semibold">{label}</span>
              <span className="text-2xs text-muted-foreground">{hint}</span>
            </li>
            {i < STEPS.length - 1 && (
              <li aria-hidden className="hidden h-px flex-1 border-t border-dashed border-ai-border md:block" />
            )}
          </Fragment>
        ))}
      </ol>
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-ai-soft px-3 py-2 text-xs text-ai">
        <span className="font-medium">Parallel screening</span>
        <span aria-hidden>·</span>
        <span>Every score has a quote</span>
        <span aria-hidden>·</span>
        <span>Resumes at the last good step if something fails</span>
      </p>
    </div>
  );
}
