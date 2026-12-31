"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { Candidate } from "@/lib/api/client";

interface Value {
  order: string[];
  names: Record<string, string>;
  blind: boolean;
}

/**
 * A name that is really a file name ("Smit_Kalathiya_Resume.pdf") shown as a person's name:
 * "Smit Kalathiya". Real names pass through unchanged.
 */
export function cleanName(raw: string): string {
  const looksLikeFile = /_|\.(pdf|docx?|txt)$|\b(resume|cv)\b/i.test(raw);
  if (!looksLikeFile) return raw;
  const cleaned = raw
    .replace(/\.(pdf|docx?|txt)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b(resume|cv|curriculum vitae)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || raw;
}

const Ctx = createContext<Value>({ order: [], names: {}, blind: false });

/** `blind` is the job's own "hide names" setting, so each job decides for itself. */
export function CandidateNamesProvider({
  candidates,
  blind,
  children,
}: {
  candidates: Candidate[];
  blind: boolean;
  children: ReactNode;
}) {
  const value = useMemo<Value>(
    () => ({
      order: candidates.map((c) => c.id),
      names: Object.fromEntries(
        candidates.map((c) => [c.id, cleanName(c.display_name)]),
      ),
      blind,
    }),
    [candidates, blind],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Whether this job hides candidate names. */
export function useNamesHidden() {
  return useContext(Ctx).blind;
}

/**
 * How to show a candidate. In blind view it is a neutral label that is stable for
 * the job; otherwise the real name. `reveal` forces the name where the email is addressed to them.
 */
export function useCandidateLabel() {
  const { order, names, blind } = useContext(Ctx);
  return (id: string, opts?: { reveal?: boolean; fallbackName?: string }) => {
    const index = order.indexOf(id);
    // Costs and history outlive the person they were about.
    const missing = order.length > 0 && index < 0 ? "Deleted candidate" : "Candidate";
    if (opts?.reveal || !blind) return names[id] ?? (opts?.fallbackName ? cleanName(opts.fallbackName) : missing);
    return index < 0 ? missing : `Candidate ${String(index + 1).padStart(2, "0")}`;
  };
}
