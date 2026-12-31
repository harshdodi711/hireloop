"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useQuota } from "@/lib/api/hooks";

const PROVIDERS: Record<string, string> = {
  google_genai: "Gemini",
};

/** "google_genai:gemini-3.8-flash" -> { provider: "Gemini", model: "gemini-3.8-flash" }. */
export function describeModel(name: string): { provider: string; model: string } {
  const colon = name.indexOf(":");
  const prefix = colon > 0 ? name.slice(0, colon) : "";
  const isProvider = prefix !== "" && !prefix.includes("/");
  const provider = isProvider ? (PROVIDERS[prefix] ?? prefix) : "Unknown";
  const rest = isProvider ? name.slice(colon + 1) : name;
  return { provider, model: rest.split("/").pop() ?? rest };
}

export const describeEmbeddings = (name: string) => (name === "fake" ? "offline keyword vectors" : describeModel(name).model);

/** Only there when something is wrong with the AI models. Evaluations has the full story. */
export function ModelBadge() {
  const { data } = useQuota();
  const warnings = data?.models?.warnings ?? [];
  if (warnings.length === 0) return null;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href="/evaluations"
            className="hidden h-8 items-center gap-2 rounded-lg px-2 text-xs text-warning outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:flex"
          />
        }
      >
        <TriangleAlert className="size-3.5" aria-hidden />
        AI model problem
      </TooltipTrigger>
      <TooltipContent className="block space-y-1 text-left">
        {warnings.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}
