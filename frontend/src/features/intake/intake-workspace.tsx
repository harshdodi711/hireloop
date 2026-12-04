"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bot, Check, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type DeployResult, type IntakeTemplate, type Rubric } from "@/lib/api/client";
import { cn } from "@/lib/utils";

import { ResumeUpload } from "../jobs/resume-upload";
import { Copilot, type ChatMsg } from "./copilot";
import { blankRubric, fromTemplate, TABS, validate, type WizardTab } from "./rubric";
import { SeedPanel } from "./seed-panel";
import { Wizard, type Step } from "./wizard";

type Phase = "seed" | "workspace" | "deployed";

interface Draft {
  phase: Phase;
  rubric: Rubric | null;
  messages: ChatMsg[];
  quickReplies: string[];
  source: string | null;
  sourceLabel: string | null;
  tab: Step;
}

const STORAGE_KEY = "hireloop.intake.draft";
const EMPTY: Draft = { phase: "seed", rubric: null, messages: [], quickReplies: [], source: null, sourceLabel: null, tab: 1 };

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const d = JSON.parse(raw) as Draft;
    // A draft with no rubric is a first AI request that never finished (failed or reloaded
    // mid-request). There is nothing to resume, so start over rather than show a dead skeleton.
    if (d.phase === "deployed" || (d.phase === "workspace" && !d.rubric)) return EMPTY;
    return { ...EMPTY, ...d };
  } catch {
    return EMPTY;
  }
}

function saveDraft(d: Draft | null) {
  try {
    if (d === null || d.phase === "seed") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
  } catch {
    /* storage unavailable: the draft just will not survive a reload */
  }
}

const tabForSection = (section: string): WizardTab => TABS.find((t) => t.sections.includes(section))?.n ?? 1;

export function IntakeWorkspace() {
  const router = useRouter();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployed, setDeployed] = useState<DeployResult | null>(null);
  const [changedTabs, setChangedTabs] = useState<Set<WizardTab>>(new Set());
  const [chatOpen, setChatOpen] = useState(false);
  const [seen, setSeen] = useState(0); // assistant replies the recruiter has seen
  const [confirmCancel, setConfirmCancel] = useState(false);
  const pending = useRef<string | null>(null); // last message, for "Try again"
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Restore an unfinished intake after a reload (browser-only, so after mount).
  // Next keeps this page alive between visits (cacheComponents), so this runs on every visit:
  // start from the saved draft and drop anything left open last time.
  useEffect(() => {
    setDraft(loadDraft());
    setDeployed(null);
    setConfirmCancel(false);
    setChatOpen(false);
    setChangedTabs(new Set());
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) saveDraft(draft);
  }, [draft, hydrated]);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const patch = useCallback((p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p })), []);

  const flash = (sections: string[]) => {
    setChangedTabs(new Set(sections.map(tabForSection)));
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setChangedTabs(new Set()), 6000);
  };

  async function ask(text: string, base: Draft, opts: { retry?: boolean } = {}) {
    pending.current = text;
    const clean = base.messages.filter((m) => !m.error);
    // On retry the user's message is already the last one in the thread.
    const withUser: ChatMsg[] = opts.retry ? clean : [...clean, { role: "user", content: text }];
    const history = withUser.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
    setDraft({ ...base, phase: "workspace", messages: withUser, quickReplies: [] });
    setBusy(true);
    try {
      const res = await api.intake.turn({ message: text, rubric: base.rubric, history, source: base.source });
      const first = base.rubric === null;
      setDraft((d) => ({
        ...d,
        rubric: res.rubric,
        messages: [...withUser, { role: "assistant", content: res.message, questions: res.questions, cost: res.cost_usd }],
        quickReplies: res.quick_replies,
        tab: first ? 1 : d.tab,
      }));
      if (first) setChatOpen(true); // show the clarifying questions right away
      else flash(res.changed);
    } catch (e) {
      if (base.rubric === null) {
        // The first request failed: nothing to edit yet, so go back to the start with the reason.
        setDraft(EMPTY);
        toast.error(`Could not draft the rubric: ${(e as Error).message}`);
        return;
      }
      setDraft((d) => ({
        ...d,
        messages: [...withUser, { role: "assistant", content: `I could not update the rubric: ${(e as Error).message}`, error: true }],
      }));
    } finally {
      setBusy(false);
      qc.invalidateQueries({ queryKey: ["credits"] }); // the counter shows what this turn spent
    }
  }

  const seed = (source: string, label: string) =>
    ask("Here is what I have for this role. Draft the full rubric and ask me only what is missing.", {
      ...EMPTY,
      source,
      sourceLabel: label,
    });

  const clone = (t: IntakeTemplate) => {
    setDraft({
      ...EMPTY,
      phase: "workspace",
      rubric: fromTemplate(t.rubric),
      sourceLabel: `Cloned from: ${t.title}`,
      messages: [
        {
          role: "assistant",
          content: `I loaded the rubric from "${t.title}" with its weights, knockouts and guardrails. Tell me what is different about this role and I will adjust it, or edit the steps directly.`,
        },
      ],
      quickReplies: ["Same role, new title", "More senior this time", "Make it fully remote"],
    });
  };

  const manual = () =>
    setDraft({
      ...EMPTY,
      phase: "workspace",
      rubric: blankRubric(),
      sourceLabel: "Filled in manually",
      messages: [
        {
          role: "assistant",
          content:
            "You're building this one by hand, so no AI is used. If you want help, describe the role or ask for a change here: each message uses a little AI credit.",
        },
      ],
    });

  const reset = () => {
    setDraft(EMPTY);
    setChangedTabs(new Set());
    setChatOpen(false);
    setSeen(0);
  };

  const cancel = () => {
    // Stay on /jobs/new and go back to its starting screen.
    setConfirmCancel(false);
    reset();
    saveDraft(null);
  };

  async function deploy() {
    if (!draft.rubric) return;
    const issues = validate(draft.rubric);
    if (issues.length) {
      patch({ tab: issues[0].tab as WizardTab });
      toast.error("Fix the issues marked in red first", { description: issues.map((i) => i.message).join("\n") });
      return;
    }
    setDeploying(true);
    try {
      const res = await api.intake.deploy({ rubric: draft.rubric, source: draft.source });
      setDeployed(res);
      setDraft((d) => ({ ...d, phase: "deployed" }));
      saveDraft(null);
      toast.success(`Rubric ${res.version} locked`, { description: "Every resume in this job is graded against exactly this standard." });
    } catch (e) {
      toast.error("Could not deploy the job", { description: (e as Error).message });
    } finally {
      setDeploying(false);
    }
  }

  const phase: Phase = deployed ? "deployed" : draft.phase;
  const replies = draft.messages.filter((m) => m.role === "assistant").length;
  const unread = chatOpen ? 0 : Math.max(0, replies - seen);
  const openChat = (open: boolean) => {
    setChatOpen(open);
    setSeen(replies);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col px-4 py-6 sm:px-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">New job</h1>
          <FlowSteps current={phase === "deployed" ? 2 : 1} />
        </div>
        {phase === "workspace" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openChat(!chatOpen)}
              aria-expanded={chatOpen}
              className={cn(
                "relative inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors",
                chatOpen ? "border-ai bg-ai text-background" : "border-ai-border bg-ai-soft text-ai hover:border-ai",
              )}
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Bot className="size-4" aria-hidden />}
              {chatOpen ? "Hide copilot" : "Ask copilot"}
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 flex size-2.5 rounded-full bg-ai ring-2 ring-background" aria-label={`${unread} new`} />
              )}
            </button>
          </div>
        )}
      </header>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Discard this job draft?</DialogTitle>
            <DialogDescription>The rubric and the copilot conversation will be lost. No job is created.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCancel(false)}>
              Keep editing
            </Button>
            <Button variant="destructive" onClick={cancel}>
              Discard draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!hydrated ? (
        <Skeleton className="h-96 w-full" />
      ) : phase === "seed" ? (
        <SeedPanel busy={busy} onSeed={seed} onClone={clone} onManual={manual} />
      ) : phase === "workspace" ? (
        <div
          className={cn(
            "grid gap-4 lg:h-[calc(100dvh-9.5rem)] lg:min-h-[560px]",
            chatOpen && "lg:grid-cols-[1fr_minmax(340px,400px)]",
          )}
        >
          <div className="flex min-h-0 flex-col">
            {draft.rubric ? (
              <Wizard
                rubric={draft.rubric}
                onChange={(r) => patch({ rubric: r })}
                step={draft.tab}
                onStep={(t) => patch({ tab: t })}
                changedTabs={changedTabs}
                deploying={deploying}
                onDeploy={deploy}
                onCancel={() => setConfirmCancel(true)}
              />
            ) : (
              <WizardPlaceholder busy={busy} />
            )}
          </div>

          {chatOpen && (
            <aside className="flex h-[70dvh] min-h-0 flex-col lg:h-auto" aria-label="Intake copilot">
              <Copilot
                messages={draft.messages}
                quickReplies={draft.quickReplies}
                busy={busy}
                source={draft.source}
                sourceLabel={draft.sourceLabel}
                onSend={(t) => ask(t, draft)}
                onRetry={() => pending.current && ask(pending.current, draft, { retry: true })}
                onReset={reset}
                onClose={() => openChat(false)}
              />
            </aside>
          )}
        </div>
      ) : (
        deployed && <Deployed result={deployed} onStarted={() => router.push(`/jobs/${deployed.job.id}`)} />
      )}
    </div>
  );
}

function FlowSteps({ current }: { current: 1 | 2 }) {
  const steps = ["Intake & rubric", "Resumes", "Screening"];
  return (
    <ol className="flex items-center gap-2 text-xs" aria-label="Job setup progress">
      {steps.map((s, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={s} className="flex items-center gap-2">
            <span
              className={cn(
                "num flex size-5 items-center justify-center rounded-full text-2xs font-semibold",
                done ? "bg-success text-background" : active ? "bg-primary text-primary-foreground" : "border text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3" aria-hidden /> : n}
            </span>
            <span className={cn(active ? "font-medium text-foreground" : "text-muted-foreground")}>{s}</span>
            {n < steps.length && <span className="h-px w-6 bg-border" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function WizardPlaceholder({ busy }: { busy: boolean }) {
  return (
    <div className="surface flex flex-1 flex-col gap-3 rounded-xl p-5">
      <div className="grid grid-cols-4 gap-2">
        {TABS.map((t) => (
          <Skeleton key={t.n} className={cn("h-12", !busy && "animate-none")} />
        ))}
      </div>
      <Skeleton className={cn("h-40", !busy && "animate-none")} />
      <Skeleton className={cn("h-32", !busy && "animate-none")} />
      {busy && <p className="text-center text-sm text-muted-foreground">Filling in all four steps…</p>}
    </div>
  );
}

function Deployed({ result, onStarted }: { result: DeployResult; onStarted: () => void }) {
  const knockouts = result.criteria.filter((c) => String(c.name).startsWith("Knockout:")).length;
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[1fr_20rem]">
      <section className="surface rounded-xl p-5">
        <h2 className="text-sm font-semibold">Step 2 · Bulk resume ingestion</h2>
        <p className="mb-4 text-xs text-muted-foreground">Screening starts when the upload finishes.</p>
        <ResumeUpload jobId={result.job.id} onStarted={onStarted} />
      </section>
      <aside className="surface h-fit rounded-xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-success-soft text-success">
            <Lock className="size-4" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-semibold">{result.job.title}</p>
            <p className="text-xs text-muted-foreground">Rubric {result.version} locked · immutable</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-muted/50 p-2">
            <dt className="text-2xs text-muted-foreground">Scored criteria</dt>
            <dd className="num text-lg font-semibold">{result.criteria.length - knockouts}</dd>
          </div>
          <div className="rounded-lg bg-muted/50 p-2">
            <dt className="text-2xs text-muted-foreground">Knockouts</dt>
            <dd className="num text-lg font-semibold">{knockouts}</dd>
          </div>
        </dl>
        <Link href={`/jobs/${result.job.id}`} className={cn(buttonVariants({ variant: "outline" }), "mt-4 w-full")}>
          Skip, add resumes later
          <ArrowRight data-icon="inline-end" />
        </Link>
      </aside>
    </div>
  );
}
