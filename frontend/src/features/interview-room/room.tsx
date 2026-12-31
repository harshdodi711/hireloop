"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Clock, FileText, Loader2, Mic, MicOff, UserRound, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, type PublicInterview } from "@/lib/api/client";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

import { Presence, type PresenceHandle } from "./presence";
import { useDictation, useReadAloud } from "./use-speech";

const EASE = [0.22, 1, 0.36, 1] as const;
const MINUTES_PER_QUESTION = 3;

/** What a candidate sees behind their private link. It never shows scores or what is being checked. */
export function InterviewRoom() {
  const { token } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const key = ["room", token];
  const room = useQuery({ queryKey: key, queryFn: () => api.room.open(token), retry: false, refetchOnWindowFocus: false });
  const save = (view: PublicInterview) => qc.setQueryData(key, view);
  const start = useMutation({ mutationFn: () => api.room.start(token), onSuccess: save });

  const it = room.data;
  const stage = room.isPending ? "loading" : !it ? "missing" : it.status === "finished" ? "finished" : it.expired ? "expired" : it.status === "ready" ? "welcome" : "talk";

  return (
    <div className="flex min-h-dvh flex-col">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stage}
          className="flex flex-1 flex-col"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          {stage === "loading" && <Centered mood="thinking" title="Opening your interview" />}
          {stage === "missing" && (
            <Centered mood="idle" title="This link does not work">
              {room.error?.message.startsWith("Cannot reach") ? "The server cannot be reached right now. Please try again in a few minutes." : "It may have been replaced by a newer one. Ask the person who sent it to you for a new link."}
            </Centered>
          )}
          {stage === "expired" && (
            <Centered mood="idle" title="This link has expired">
              Ask the person who sent it to you for a new one. Answers you already gave are saved.
            </Centered>
          )}
          {stage === "finished" && (
            <Centered mood="idle" title="Thank you, that is everything">
              Your answers are with the hiring team. A person reads them and decides what happens next. You can close this page.
            </Centered>
          )}
          {stage === "welcome" && it && <Welcome view={it} pending={start.isPending} error={start.error?.message} onStart={() => start.mutate()} />}
          {stage === "talk" && it && <Talk token={token} view={it} onView={save} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Centered({ mood, title, children }: { mood: "idle" | "thinking"; title: string; children?: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <Presence mood={mood} className="w-56" />
      <h1 className="mt-6 font-heading text-4xl font-semibold tracking-tight text-balance">{title}</h1>
      {children && <p className="mt-3 text-base text-muted-foreground text-pretty">{children}</p>}
    </main>
  );
}

function Welcome({ view, pending, error, onStart }: { view: PublicInterview; pending: boolean; error?: string; onStart: () => void }) {
  const until = new Intl.DateTimeFormat("en", { weekday: "long", day: "numeric", month: "long" }).format(new Date(view.expires_at));
  const facts = [
    {
      icon: <Clock />,
      title: `${plural(view.total_questions, "question")}, about ${view.total_questions * MINUTES_PER_QUESTION} minutes`,
      text: `There is no timer. You can stop and come back to this link until ${until}.`,
    },
    {
      icon: <UserRound />,
      title: "An AI asks, a person decides",
      text: "The interviewer is an AI. It also prepares a scored summary of your answers for the hiring team, who read them and make the decision.",
    },
    {
      icon: <FileText />,
      title: "Your answers are saved as text",
      text: "No audio or video is recorded. Write the way you talk: spelling and style do not count.",
    },
  ];
  return (
    <>
      <header className="px-6 py-5 sm:px-10">
        <Logo />
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-x-16 gap-y-8 px-6 pb-16 sm:px-10 lg:grid-cols-[1.1fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          <Presence mood="idle" className="-ml-6 w-64 sm:w-80" />
          <h1 className="mt-6 font-heading text-5xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-6xl">Your interview for {view.job_title}</h1>
          <p className="mt-4 max-w-md text-lg text-muted-foreground text-pretty">Tell it about your own work, in your own words. Specific examples help most.</p>
          <Button size="lg" className="mt-8 h-12 px-6 text-base" onClick={onStart} disabled={pending}>
            {pending && <Loader2 className="animate-spin" data-icon="inline-start" />}
            Start the interview
            <ArrowRight data-icon="inline-end" />
          </Button>
          {error && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </motion.div>
        <ul className="space-y-8">
          {facts.map((f, i) => (
            <motion.li
              key={f.title}
              className="flex gap-4 [&_svg]:mt-1 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-ai"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.15 + i * 0.09, ease: EASE }}
            >
              {f.icon}
              <div>
                <h2 className="font-heading text-lg font-semibold tracking-tight">{f.title}</h2>
                <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            </motion.li>
          ))}
        </ul>
      </main>
    </>
  );
}

function Talk({ token, view, onView }: { token: string; view: PublicInterview; onView: (v: PublicInterview) => void }) {
  const asked = view.messages[view.messages.length - 1];
  const draftKey = `interview-draft:${view.turn}`;
  // The draft survives a reload, in this tab only.
  const [text, setText] = useState(() => sessionStorage.getItem(draftKey) ?? "");
  const [ending, setEnding] = useState(false);
  const presence = useRef<PresenceHandle>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const write = (next: string) => {
    const cut = next.slice(0, view.max_answer_chars);
    setText(cut);
    sessionStorage.setItem(draftKey, cut);
    presence.current?.nudge();
  };
  const voice = useReadAloud();
  const mic = useDictation((said) => write(text ? `${text.trimEnd()} ${said}` : said));

  const moved = (next: PublicInterview) => {
    if (next.turn !== view.turn) {
      sessionStorage.removeItem(draftKey);
      setText("");
    }
    onView(next);
    const last = next.messages.at(-1);
    if (voice.on && last && next.status !== "finished") voice.say([last.lead, last.text].filter(Boolean).join(" "));
  };
  const send = useMutation({ mutationFn: () => api.room.answer(token, { text, turn: view.turn }), onSuccess: moved });
  const finish = useMutation({ mutationFn: () => api.room.finish(token), onSuccess: moved });

  const submit = () => {
    if (!text.trim() || send.isPending) return;
    mic.stop();
    voice.hush();
    send.mutate();
  };

  // The next question is where the person continues, so the cursor goes there.
  useEffect(() => box.current?.focus({ preventScroll: true }), [view.turn]);

  const answered = view.messages.filter((x) => x.kind === "answer").length;
  const mood = send.isPending ? "thinking" : voice.speaking ? "speaking" : text || mic.on ? "listening" : "idle";
  const left = view.max_answer_chars - text.length;

  return (
    <>
      <header className="flex items-center justify-between gap-4 px-6 py-5 sm:px-10">
        <Logo markOnly />
        <p className="min-w-0 truncate text-sm text-muted-foreground">{view.job_title}</p>
        <Button variant="ghost" onClick={() => setEnding(true)} disabled={answered === 0 || send.isPending}>
          Finish early
        </Button>
      </header>

      <Progress at={view.question} total={view.total_questions} />

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 pb-8 sm:px-10">
        <div className="flex flex-1 flex-col justify-center py-6">
          <Presence ref={presence} mood={mood} className="-ml-4 w-40 sm:w-48" />
          <AnimatePresence mode="wait">
            <motion.div
              key={view.turn}
              className="mt-4 min-h-32"
              aria-live="polite"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -24 }}
              transition={{ duration: 0.35, ease: EASE }}
            >
              <p className="text-base text-muted-foreground">
                {asked.kind === "follow_up" ? "One more thing about that" : asked.kind === "clarify" ? "In other words" : (asked.lead ?? `Question ${view.question + 1} of ${view.total_questions}`)}
              </p>
              <Words text={asked.text} />
            </motion.div>
          </AnimatePresence>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className={cn("surface rounded-xl p-2 transition-[border-color,box-shadow] duration-200 focus-within:border-ai focus-within:ring-3 focus-within:ring-ai/20", send.isPending && "opacity-60")}>
            <Textarea
              ref={box}
              value={text}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
              }}
              disabled={send.isPending}
              aria-label="Your answer"
              placeholder="Write your answer"
              className="field-sizing-content max-h-72 min-h-28 resize-none border-0 bg-transparent px-3 py-2 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
            <div className="flex items-center gap-1 px-1 pt-1">
              {mic.supported && (
                <Button type="button" variant={mic.on ? "secondary" : "ghost"} onClick={mic.on ? mic.stop : mic.start} disabled={send.isPending} aria-pressed={mic.on}>
                  {mic.on ? <MicOff data-icon="inline-start" className="text-ai" /> : <Mic data-icon="inline-start" />}
                  {mic.on ? "Stop" : "Dictate"}
                </Button>
              )}
              {voice.supported && (
                <Button type="button" variant="ghost" onClick={() => voice.toggle(asked.text)} aria-pressed={voice.on}>
                  {voice.on ? <Volume2 data-icon="inline-start" className="text-ai" /> : <VolumeX data-icon="inline-start" />}
                  <span className="hidden sm:inline">{voice.on ? "Reading aloud" : "Read aloud"}</span>
                </Button>
              )}
              <span className={cn("ml-auto mr-2 text-xs tabular-nums", left < 200 ? "text-warning" : "text-muted-foreground")}>
                {left < 500 ? `${left} characters left` : text ? <span className="hidden sm:inline">Ctrl + Enter to send</span> : null}
              </span>
              <Button type="submit" disabled={!text.trim() || send.isPending}>
                {send.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
                {send.isPending ? "Reading your answer" : "Send answer"}
              </Button>
            </div>
          </div>
          {(send.error || mic.problem) && (
            <p className="mt-2 text-sm text-destructive" role="alert">
              {send.error ? `${send.error.message} Your answer is still here, so you can send it again.` : mic.problem}
            </p>
          )}
          {mic.on && <p className="mt-2 text-xs text-muted-foreground">Dictation uses your browser&apos;s speech service, which may send your voice to the browser&apos;s maker. HireLoop only receives the text.</p>}
        </form>

        <Earlier view={view} />
      </main>

      <ConfirmDialog
        open={ending}
        onOpenChange={setEnding}
        title="Finish the interview now?"
        description={`Your ${plural(answered, "answer")} so far ${answered === 1 ? "is" : "are"} handed in, and you cannot continue after this. To take a break instead, just close the page.`}
        confirmLabel="Finish and hand in"
        pending={finish.isPending}
        onConfirm={() => finish.mutate()}
      />
    </>
  );
}

function Progress({ at, total }: { at: number; total: number }) {
  return (
    <div
      className="mx-auto flex w-full max-w-3xl gap-1.5 px-6 sm:px-10"
      role="progressbar"
      aria-label="Interview progress"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={at + 1}
      aria-valuetext={`Question ${at + 1} of ${total}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <motion.span className="block h-full rounded-full bg-ai" initial={false} animate={{ width: i < at ? "100%" : i === at ? "50%" : "0%" }} transition={{ duration: 0.6, ease: EASE }} />
        </span>
      ))}
    </div>
  );
}

/** The question arrives word by word, quickly, like someone saying it. */
function Words({ text }: { text: string }) {
  const words = text.split(/\s+/);
  const step = Math.min(0.035, 0.9 / words.length);
  return (
    <h1 className="mt-2 font-heading text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((w, i) => (
          <motion.span key={i} className="inline-block whitespace-pre" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.1 + i * step, ease: EASE }}>
            {w}{" "}
          </motion.span>
        ))}
      </span>
    </h1>
  );
}

/** What was said before, closed by default, for people who want to look back. */
function Earlier({ view }: { view: PublicInterview }) {
  const [open, setOpen] = useState(false);
  const past = view.messages.slice(0, -1);
  if (past.length === 0) return <div className="h-14" />;
  return (
    <section className="mt-6">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex h-8 items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        Your earlier answers
      </button>
      {open && (
        <motion.ol className="mt-3 space-y-4 border-t pt-4" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
          {past.map((x, i) => (
            <li key={i} className={cn("text-sm leading-relaxed whitespace-pre-wrap", x.kind === "answer" ? "pl-4" : "text-muted-foreground")}>
              {x.text}
            </li>
          ))}
        </motion.ol>
      )}
    </section>
  );
}
