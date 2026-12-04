"use client";

import { ArrowUp, Bot, Check, ChevronDown, Coins, FileText, Loader2, RotateCcw, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useCredits } from "@/lib/api/hooks";
import { formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  questions?: string[];
  error?: boolean;
  cost?: number | null;
}

/** Longest message the copilot reads; the server trims at the same size. */
const MAX_MESSAGE_CHARS = 4000;
const MAX_INPUT_PX = 160;

export function Copilot({
  messages,
  quickReplies,
  busy,
  sourceLabel,
  source,
  onSend,
  onRetry,
  onReset,
  onClose,
}: {
  messages: ChatMsg[];
  quickReplies: string[];
  busy: boolean;
  sourceLabel: string | null;
  source: string | null;
  onSend: (text: string) => void;
  onRetry: () => void;
  onReset: () => void;
  onClose?: () => void;
}) {
  const credits = useCredits().data;
  const outOfCredit = !!credits?.available && (credits.remaining_usd ?? 0) <= 0;
  const [draft, setDraft] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [showSource, setShowSource] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

  // New suggestions replace the old picks.
  const repliesKey = quickReplies.join("|");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked([]);
  }, [repliesKey]);

  // Grow with the text; scroll only past the cap.
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
    el.style.overflowY = el.scrollHeight > MAX_INPUT_PX ? "auto" : "hidden";
  }, [draft]);

  const message = [...picked, draft.trim()].filter(Boolean).join(". ");
  const send = () => {
    if (!message || busy) return;
    onSend(message);
    setDraft("");
    setPicked([]);
  };
  const toggle = (q: string) => setPicked((p) => (p.includes(q) ? p.filter((x) => x !== q) : [...p, q]));
  const last = messages[messages.length - 1];
  const showChips = quickReplies.length > 0 && !busy && last?.role === "assistant" && !last.error;

  return (
    <div className="surface flex min-h-0 flex-1 flex-col rounded-xl">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-7 items-center justify-center rounded-lg bg-ai-soft text-ai">
            <Bot className="size-4" aria-hidden />
          </span>
          Intake copilot
        </p>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={onReset} title="Discard this draft and start again">
            <RotateCcw data-icon="inline-start" />
            Start over
          </Button>
          {onClose && (
            <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close the copilot">
              <X />
            </Button>
          )}
        </div>
      </div>

      {sourceLabel && (
        <div className="border-b px-4 py-2">
          <button
            type="button"
            onClick={() => setShowSource((v) => !v)}
            disabled={!source}
            className="flex w-full items-center gap-2 text-left text-xs text-muted-foreground enabled:hover:text-foreground"
            aria-expanded={showSource}
          >
            <FileText className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{sourceLabel}</span>
            {source && <ChevronDown className={cn("ml-auto size-3.5 shrink-0 transition-transform", showSource && "rotate-180")} aria-hidden />}
          </button>
          {showSource && source && (
            <pre className="mt-2 max-h-40 overflow-y-auto rounded-md bg-muted/50 p-2 font-sans text-xs whitespace-pre-wrap">{source}</pre>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.map((m, i) => (
          <Bubble key={i} m={m} onRetry={i === messages.length - 1 && m.error ? onRetry : undefined} />
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin text-ai" aria-hidden />
            {messages.length <= 1 ? "Drafting all four steps…" : "Updating the rubric…"}
          </div>
        )}
        <div ref={end} />
      </div>

      <div className="space-y-2 border-t p-3">
        {showChips && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick replies: pick one or more, then send">
            {quickReplies.map((q) => {
              const on = picked.includes(q);
              return (
                <button
                  key={q}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(q)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors",
                    on ? "border-ai bg-ai text-background" : "border-ai-border bg-ai-soft text-ai hover:border-ai",
                  )}
                >
                  {on && <Check className="size-3" aria-hidden />}
                  {q}
                </button>
              );
            })}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-end gap-2 rounded-xl border bg-background p-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
        >
          <textarea
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={MAX_MESSAGE_CHARS}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={picked.length ? "Add anything else, or just send" : "Reply, or ask for a change…"}
            title='e.g. "Add a custom requirement worth 20% for production RAG experience"'
            aria-label="Message the copilot"
            className="min-h-9 flex-1 resize-none overflow-hidden bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" size="icon" disabled={busy || !message} aria-label="Send">
            <ArrowUp />
          </Button>
        </form>
        {draft.length >= MAX_MESSAGE_CHARS * 0.8 && (
          <p className={cn("num px-1 text-right text-2xs", draft.length >= MAX_MESSAGE_CHARS ? "text-destructive" : "text-muted-foreground")}>
            {draft.length.toLocaleString()} / {MAX_MESSAGE_CHARS.toLocaleString()}
          </p>
        )}
        <p className={cn("flex items-center gap-1 px-1 text-2xs", outOfCredit ? "text-destructive" : "text-muted-foreground")}>
          <Coins className="size-3" aria-hidden />
          {outOfCredit
            ? "Out of AI credits: messages will fail. Editing the steps is free."
            : "Each message uses AI credits. Editing the steps is free."}
        </p>
      </div>
    </div>
  );
}

function Bubble({ m, onRetry }: { m: ChatMsg; onRetry?: () => void }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm whitespace-pre-wrap text-primary-foreground">{m.content}</p>
      </div>
    );
  }
  return (
    <div className={cn("max-w-[92%] rounded-2xl rounded-bl-md border px-3.5 py-2.5 text-sm", m.error ? "border-destructive/30 bg-destructive/5" : "bg-card")}>
      <p className="whitespace-pre-wrap">{m.content}</p>
      {m.questions && m.questions.length > 0 && (
        <ol className="mt-2 space-y-1.5 border-t pt-2">
          {m.questions.map((q, i) => (
            <li key={i} className="flex gap-2 text-sm">
              <span className="num mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-ai-soft text-2xs font-semibold text-ai">{i + 1}</span>
              <span>{q}</span>
            </li>
          ))}
        </ol>
      )}
      {m.cost != null && (
        <p className="num mt-1.5 text-right text-2xs text-muted-foreground" title="Estimated AI cost of this reply">
          ≈ {formatUsd(m.cost)}
        </p>
      )}
      {onRetry && (
        <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
          <RotateCcw data-icon="inline-start" />
          Try again
        </Button>
      )}
    </div>
  );
}
