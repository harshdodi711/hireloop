"use client";

import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, ChevronDown, Mail, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { AiLabel } from "@/components/hl/actor-labels";
import { ConfirmDialog } from "@/components/hl/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useDecide } from "@/lib/api/hooks";
import type { OutreachDraft, OutreachPending } from "@/lib/api/types";
import { formatSlot, plural } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Edit {
  send: boolean;
  subject: string;
  body: string;
}

function DraftCard({ draft, edit, onChange }: { draft: OutreachDraft; edit: Edit; onChange: (e: Edit) => void }) {
  const [showQuestions, setShowQuestions] = useState(false);
  const blocked = !draft.to;
  return (
    <li className={cn("rounded-xl border border-dashed border-ai-border bg-ai-soft/40", !edit.send && "opacity-60")}>
      <header className="flex items-center justify-between gap-3 border-b border-dashed border-ai-border px-4 py-3">
        <div className="min-w-0">
          {/* The email is addressed to this person, so the name is shown even in blind view. */}
          <p className="flex items-center gap-2 text-sm font-semibold">
            {draft.display_name} <AiLabel />
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Mail className="size-3" aria-hidden />
              {draft.to ?? "no email address"}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-3" aria-hidden />
              {formatSlot(draft.slot.start)}
            </span>
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
          Send
          <Switch
            checked={edit.send && !blocked}
            disabled={blocked}
            onCheckedChange={(send) => onChange({ ...edit, send })}
            aria-label={`Send to ${draft.display_name}`}
          />
        </label>
      </header>

      <div className="space-y-3 px-4 py-3">
        {draft.issues.map((issue) => (
          <p key={issue} className="flex items-center gap-2 text-xs text-warning">
            <TriangleAlert className="size-3.5" aria-hidden /> {issue}. This email cannot be sent.
          </p>
        ))}
        <Input
          aria-label={`Subject for ${draft.display_name}`}
          value={edit.subject}
          onChange={(e) => onChange({ ...edit, subject: e.target.value })}
          disabled={!edit.send}
          className="font-medium"
        />
        <Textarea
          aria-label={`Message for ${draft.display_name}`}
          value={edit.body}
          onChange={(e) => onChange({ ...edit, body: e.target.value })}
          rows={9}
          disabled={!edit.send}
        />
        <p className="text-xs text-muted-foreground">A calendar invite (.ics) for the time above is attached.</p>

        <button
          type="button"
          onClick={() => setShowQuestions((v) => !v)}
          aria-expanded={showQuestions}
          className="flex items-center gap-1 text-xs font-medium text-primary"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", !showQuestions && "-rotate-90")} aria-hidden />
          {draft.questions.length} interview questions (for you, not sent)
        </button>
        <AnimatePresence initial={false}>
          {showQuestions && (
            <motion.ol
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="space-y-2 overflow-hidden"
            >
              {draft.questions.map((q, i) => (
                <li key={i} className="text-sm">
                  <span className="num mr-2 text-xs text-muted-foreground">{i + 1}.</span>
                  {q.question}
                  <span className="ml-2 text-xs text-muted-foreground">({q.criterion})</span>
                </li>
              ))}
            </motion.ol>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

export function OutreachReview({ jobId, pending }: { jobId: string; pending: OutreachPending }) {
  const decide = useDecide(jobId);
  const [confirming, setConfirming] = useState(false);
  const [edits, setEdits] = useState<Record<string, Edit>>(() =>
    Object.fromEntries(
      pending.drafts.map((d) => [d.approval_id, { send: !!d.to, subject: d.subject, body: d.body }]),
    ),
  );

  const sending = pending.drafts.filter((d) => edits[d.approval_id].send && d.to);
  const emptyField = sending.some((d) => !edits[d.approval_id].subject.trim() || !edits[d.approval_id].body.trim());

  const submit = () =>
    decide.mutate(
      {
        approved: false, // anything not listed below is not sent
        outreach: pending.drafts.map((d) => ({
          approval_id: d.approval_id,
          approved: edits[d.approval_id].send && !!d.to,
          subject: edits[d.approval_id].subject,
          body: edits[d.approval_id].body,
        })),
      },
      { onSuccess: () => setConfirming(false) },
    );

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">Interview emails</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Drafted by the AI, one time slot per candidate. Nothing leaves the system until you approve below. You can edit
          the text or switch a candidate off.
        </p>
      </div>
      <ul className="space-y-3">
        {pending.drafts.map((d) => (
          <DraftCard
            key={d.approval_id}
            draft={d}
            edit={edits[d.approval_id]}
            onChange={(e) => setEdits((cur) => ({ ...cur, [d.approval_id]: e }))}
          />
        ))}
      </ul>
      <div className="flex items-center justify-between gap-3 surface rounded-xl px-4 py-3">
        <p className="text-sm text-muted-foreground">
          {sending.length === 0 ? "No emails will be sent." : `${plural(sending.length, "email")} will be sent.`}
          {emptyField && <span className="ml-2 text-destructive">A subject or message is empty.</span>}
        </p>
        <Button disabled={emptyField || decide.isPending} onClick={() => (sending.length === 0 ? submit() : setConfirming(true))}>
          {sending.length === 0 ? "Finish without sending" : `Approve and send ${sending.length}`}
        </Button>
      </div>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Send ${plural(sending.length, "email")}?`}
        description="Each email goes out with a calendar invite. This cannot be undone."
        confirmLabel="Send now"
        pending={decide.isPending}
        onConfirm={submit}
      >
        <ul className="space-y-1 text-sm">
          {sending.map((d) => (
            <li key={d.approval_id}>
              {d.display_name} <span className="text-muted-foreground">· {d.to}</span>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </section>
  );
}
