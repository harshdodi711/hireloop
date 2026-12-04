"use client";

import { Cpu } from "lucide-react";

import { useQuota } from "@/lib/api/hooks";

const PROVIDERS: Record<string, string> = {
  google_genai: "Gemini",
  groq: "Groq",
  ollama: "Ollama (local)",
  openai: "OpenAI",
  anthropic: "Anthropic",
};

/** "groq:openai/gpt-oss-20b" -> { provider: "Groq", model: "gpt-oss-20b" }. A bare name is OpenRouter's. */
export function describeModel(name: string): { provider: string; model: string } {
  const colon = name.indexOf(":");
  const prefix = colon > 0 ? name.slice(0, colon) : "";
  const isProvider = prefix !== "" && !prefix.includes("/");
  const provider = isProvider ? (PROVIDERS[prefix] ?? prefix) : "OpenRouter";
  const rest = isProvider ? name.slice(colon + 1) : name;
  return { provider, model: rest.split("/").pop() ?? rest };
}

/** Which AI models the API is configured to use, as set in .env. Details on hover. */
export function ModelBadge() {
  const { data } = useQuota();
  // An API started before this field existed sends no `models`: show nothing rather than crash.
  if (!data?.models) return null;

  const fast = describeModel(data.models.fast);
  const strong = describeModel(data.models.strong);
  const providers = [...new Set([fast.provider, strong.provider])].join(" + ");
  const models =
    fast.model === strong.model ? fast.model : `${fast.model} / ${strong.model}`;
  const embeddings =
    data.models.embeddings === "fake"
      ? "offline keyword vectors (fake)"
      : data.models.embeddings;

  const lines = [
    `Fast model (copilot, screening, emails): ${data.models.fast}`,
    `Strong model (criteria, critic, interview kits): ${data.models.strong}`,
    `Embeddings (resume search): ${embeddings}`,
  ];

  return (
    <div
      title={lines.join("\n")}
      aria-label={`AI models: ${lines.join(". ")}`}
      className="hidden max-w-72 items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1 text-xs text-muted-foreground lg:flex"
    >
      <Cpu className="size-3.5 shrink-0" aria-hidden />
      <span className="font-medium text-foreground">{providers}</span>
      <span className="truncate">{models}</span>
    </div>
  );
}
