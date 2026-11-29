"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { Candidate } from "@/lib/api/client";
import { useBlind } from "@/lib/blind";

interface Value {
  order: string[];
  names: Record<string, string>;
}

const Ctx = createContext<Value>({ order: [], names: {} });

export function CandidateNamesProvider({ candidates, children }: { candidates: Candidate[]; children: ReactNode }) {
  const value = useMemo<Value>(
    () => ({
      order: candidates.map((c) => c.id),
      names: Object.fromEntries(candidates.map((c) => [c.id, c.display_name])),
    }),
    [candidates],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * How to show a candidate. In blind view (the default) it is a neutral label that is stable for
 * the job; otherwise the real name. `reveal` forces the name where the email is addressed to them.
 */
export function useCandidateLabel() {
  const { order, names } = useContext(Ctx);
  const [blind] = useBlind();
  return (id: string, opts?: { reveal?: boolean; fallbackName?: string }) => {
    const name = names[id] ?? opts?.fallbackName ?? "Unknown";
    if (opts?.reveal || !blind) return name;
    const index = order.indexOf(id);
    return `Candidate ${String(index >= 0 ? index + 1 : 0).padStart(2, "0")}`;
  };
}
