"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  Coins,
  Copy,
  ExternalLink,
  Loader2,
  Paperclip,
  PencilLine,
  Sparkles,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { useState } from "react";
import { useDropzone } from "react-dropzone";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type IntakeTemplate } from "@/lib/api/client";
import { useCredits } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

const EXAMPLE =
  "Need a Senior Full-Stack dev in Mumbai, 4+ yrs, Next.js + Express, must handle production scale, no job hoppers. Hybrid 3 days. Budget ~40 LPA.";

/**
 * One way in with AI (type, paste or drop a JD: they all end up as text the copilot drafts from),
 * and two free ways that skip the AI.
 */
export function SeedPanel({
  busy,
  onSeed,
  onClone,
  onManual,
}: {
  busy: boolean;
  onSeed: (source: string, label: string) => void;
  onClone: (t: IntakeTemplate) => void;
  onManual: () => void;
}) {
  const credits = useCredits().data;
  const outOfCredit = !!credits?.available && (credits.remaining_usd ?? 0) <= 0;
  const [text, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [showClone, setShowClone] = useState(false);
  const working = busy || parsing;

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    multiple: false,
    noClick: true,
    noKeyboard: true,
    maxSize: 5 * 1024 * 1024,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        [".docx"],
      "text/markdown": [".md"],
      "text/plain": [".txt"],
    },
    disabled: working || outOfCredit,
    onDropRejected: (r) =>
      toast.error("That file was not accepted", {
        description: r[0]?.errors[0]?.message,
      }),
    onDropAccepted: async ([file]) => {
      setParsing(true);
      try {
        const parsed = await api.intake.parseJd(file);
        if (parsed.markdown.length > MAX_JD_CHARS)
          toast.info(`Long file: the copilot reads the first ${MAX_JD_CHARS.toLocaleString()} characters.`);
        onSeed(parsed.markdown.slice(0, MAX_JD_CHARS), `Job description: ${parsed.filename}`);
      } catch (e) {
        toast.error("Could not read the file", {
          description: (e as Error).message,
        });
      } finally {
        setParsing(false);
      }
    },
  });

  const ready = text.trim().length >= 10;
  const covered = HINTS.filter((h) => h.test.test(text));

  return (
    <div className="mx-auto max-w-3xl pt-2 sm:pt-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-ai-soft text-ai">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Describe the role
          </h2>
          <p className="text-sm text-muted-foreground">
            Paste notes or a JD, or drop the file. The copilot drafts all four
            steps and asks only what is missing.
          </p>
        </div>
      </div>

      <form
        {...getRootProps()}
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSeed(text.trim(), "Pasted notes");
        }}
        className={cn(
          "surface relative overflow-hidden rounded-2xl transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
          isDragActive && "border-primary ring-3 ring-primary/30",
        )}
      >
        <input {...getInputProps()} aria-label="Upload job description" />

        {/* Out of credit: the AI way in is shown but locked, so the free options below are the obvious next step. */}
        <div
          inert={outOfCredit}
          aria-hidden={outOfCredit}
          className={cn(
            outOfCredit &&
              "pointer-events-none blur-[3px] select-none opacity-40",
          )}
        >
          {isDragActive || parsing ? (
            <div className="flex min-h-56 flex-col items-center justify-center gap-2 bg-accent/40 text-center">
              {parsing ? (
                <Loader2 className="size-7 animate-spin text-ai" aria-hidden />
              ) : (
                <UploadCloud className="size-7 text-ai" aria-hidden />
              )}
              <p className="text-sm font-medium">
                {parsing ? "Reading the file…" : "Drop the JD to draft from it"}
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, DOCX, Markdown or text · up to 5 MB
              </p>
            </div>
          ) : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_JD_CHARS}
              placeholder={
                "Paste a JD, a Slack message from the hiring manager, or rough bullet points.\nYou can also drop a PDF or DOCX anywhere on this box."
              }
              aria-label="Job notes"
              disabled={busy}
              className="block min-h-56 w-full resize-none bg-transparent px-4 pt-4 pb-2 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/80 disabled:opacity-60 sm:px-5"
            />
          )}

          {text.length >= MAX_JD_CHARS * 0.7 && (
            <p className={cn("num px-4 pb-1 text-right text-2xs sm:px-5", text.length >= MAX_JD_CHARS ? "text-destructive" : "text-muted-foreground")}>
              {text.length.toLocaleString()} / {MAX_JD_CHARS.toLocaleString()} characters
            </p>
          )}
          <div
            className="flex flex-wrap gap-1.5 px-4 pb-3 sm:px-5"
            aria-label="Helpful to include"
          >
            {HINTS.map((h) => {
              const on = covered.includes(h);
              return (
                <span
                  key={h.label}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-2xs transition-colors",
                    on
                      ? "border-success/40 bg-success-soft text-success"
                      : "border-dashed text-muted-foreground",
                  )}
                >
                  {on && <Check className="size-3" aria-hidden />}
                  {h.label}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2.5 sm:px-4">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={open}
                disabled={working}
              >
                <Paperclip data-icon="inline-start" />
                Attach file
              </Button>
              {!text ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setText(EXAMPLE)}
                  disabled={working}
                >
                  <Wand2 data-icon="inline-start" />
                  Try an example
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setText("")}
                  disabled={working}
                >
                  Clear
                </Button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <span
                className="hidden items-center gap-1 text-2xs text-muted-foreground sm:inline-flex"
                title="Drafting the rubric is one AI call"
              >
                <Coins className="size-3" aria-hidden />
                Uses AI credits
              </span>
              <Button type="submit" disabled={working || !ready}>
                {busy ? (
                  <Loader2 className="animate-spin" data-icon="inline-start" />
                ) : (
                  <Sparkles data-icon="inline-start" />
                )}
                {busy ? "Drafting…" : "Draft the rubric"}
              </Button>
            </div>
          </div>
        </div>

        {outOfCredit && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
            <p className="text-sm font-semibold">Out of AI credits</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Drafting with the copilot needs OpenRouter credit. Top up, or
              start without AI below: both options are free.
            </p>
            <a
              href="https://openrouter.ai/settings/credits"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Top up on OpenRouter
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </div>
        )}
      </form>

      <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" aria-hidden />
        or start without AI · free
        <span className="h-px flex-1 bg-border" aria-hidden />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FreeOption
          icon={Copy}
          title="Copy a past job"
          body="Reuse its weights, knockouts and guardrails"
          onClick={() => setShowClone((v) => !v)}
          expanded={showClone}
          disabled={busy}
        />
        <FreeOption
          icon={PencilLine}
          title="Fill in manually"
          body="Open the four steps with standard defaults"
          onClick={onManual}
          disabled={busy}
        />
      </div>

      {showClone && (
        <div className="surface mt-3 rounded-xl p-2">
          <CloneList onClone={onClone} />
        </div>
      )}
    </div>
  );
}

/** What makes a strong first draft. Lights up as the notes mention it, so gaps are obvious before spending credit. */
/** Most job-description text the copilot reads; the server trims at the same size. */
const MAX_JD_CHARS = 8000;

const HINTS: { label: string; test: RegExp }[] = [
  {
    label: "Title & level",
    test: /\b(senior|junior|lead|staff|principal|mid|head|intern|engineer|developer|manager|designer|analyst)\b/i,
  },
  { label: "Experience", test: /\d+\s*\+?\s*(-\s*\d+\s*)?(yrs?|years?)\b/i },
  {
    label: "Location / remote",
    test: /\b(remote|hybrid|on-?site|office|wfh|based in|mumbai|bangalore|bengaluru|delhi|pune|hyderabad|chennai|london|new york)\b/i,
  },
  {
    label: "Must-have skills",
    test: /\b(must|required|need|strong|experience (with|in)|proficient|\.js|react|python|java|go|sql|aws|node)\b/i,
  },
  {
    label: "Budget",
    test: /\b(lpa|ctc|salary|budget|comp|\$\s*\d|₹|per annum)/i,
  },
];

function FreeOption({
  icon: Icon,
  title,
  body,
  onClick,
  expanded,
  disabled,
}: {
  icon: typeof Copy;
  title: string;
  body: string;
  onClick: () => void;
  expanded?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={expanded}
      className={cn(
        "group flex items-center gap-3 rounded-xl border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 disabled:pointer-events-none disabled:opacity-50",
        expanded && "border-primary/40 bg-accent/40",
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:text-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {body}
        </span>
      </span>
      {expanded === undefined ? (
        <ArrowRight
          className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      ) : (
        <ChevronDown
          className={cn(
            "size-4 text-muted-foreground transition-transform",
            expanded && "rotate-180",
          )}
          aria-hidden
        />
      )}
    </button>
  );
}

function CloneList({ onClone }: { onClone: (t: IntakeTemplate) => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["intake-templates"],
    queryFn: api.intake.templates,
  });
  if (isLoading)
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!data?.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No past jobs yet. Once you lock a rubric, you can copy it here.
      </p>
    );
  return (
    <ul className="max-h-72 divide-y overflow-y-auto">
      {data.map((t) => {
        const r = t.rubric;
        const skills = r.must_have.length + r.nice_to_have.length;
        return (
          <li key={t.job_id}>
            <button
              type="button"
              onClick={() => onClone(t)}
              className="group flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted/50"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{t.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {t.structured
                    ? `${t.version ?? "v1.0"} · ${skills} skills · ${r.knockouts.filter((k) => k.enabled).length} knockouts`
                    : `${r.custom_criteria.length} criteria (older job)`}
                  {" · "}
                  {new Date(t.created_at).toLocaleDateString()}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100">
                Copy
                <ArrowRight className="size-3.5" aria-hidden />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
