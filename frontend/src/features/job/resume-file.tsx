"use client";

import { Download, ExternalLink, FileText, FileX2, Loader2, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";

import { EmptyState } from "@/components/hl/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export interface ResumeRef {
  jobId: string;
  candidateId: string;
  /** How the candidate is shown on screen: their name, or "Candidate 03". */
  label: string;
  /** The job hides names, and the PDF shows them, so ask before opening it. */
  hidden: boolean;
}

/** Opens a candidate's original PDF on top of the page you are on. */
export function ResumeButton({ className, ...resume }: ResumeRef & { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className={className} onClick={() => setOpen(true)}>
        <FileText data-icon="inline-start" />
        Resume
      </Button>
      <ResumeDialog resume={open ? resume : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** For lists: one dialog for the whole table, showing whichever resume was asked for. */
export function ResumeDialog({ resume, onClose }: { resume: ResumeRef | null; onClose: () => void }) {
  return (
    <Dialog open={!!resume} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[92dvh] max-w-[min(60rem,calc(100vw-1.5rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(60rem,calc(100vw-1.5rem))]">
        <DialogTitle className="sr-only">Resume of {resume?.label}</DialogTitle>
        {resume && <ResumePdf key={resume.candidateId} {...resume} className="flex-1" barClassName="pr-12" />}
      </DialogContent>
    </Dialog>
  );
}

/** The original PDF as the candidate sent it, with a bar to open or save it. */
export function ResumePdf({ jobId, candidateId, label, hidden, className, barClassName }: ResumeRef & { className?: string; barClassName?: string }) {
  const [revealed, setRevealed] = useState(false);
  const covered = hidden && !revealed;
  const { url, error } = useResumePdf(jobId, candidateId, !covered);
  const link = cn(buttonVariants({ variant: "ghost", size: "sm" }));

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className={cn("flex h-12 shrink-0 items-center justify-between gap-3 border-b px-4", barClassName)}>
        <p className="truncate text-sm font-medium">{label}</p>
        {url && (
          <div className="flex shrink-0 gap-1">
            <a href={url} target="_blank" rel="noopener noreferrer" className={link}>
              <ExternalLink data-icon="inline-start" />
              New tab
            </a>
            <a href={url} download={`${label}.pdf`} className={link}>
              <Download data-icon="inline-start" />
              Download
            </a>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center bg-muted/40">
        {covered ? (
          <EmptyState
            className="border-0"
            icon={<ShieldAlert />}
            title="This shows who they are"
            description="Names are hidden in this job. The original PDF has the candidate's name, contacts and maybe a photo."
            action={<Button onClick={() => setRevealed(true)}>Show the resume</Button>}
          />
        ) : error ? (
          <EmptyState className="border-0" icon={<FileX2 />} title="Could not open the PDF" description={error} />
        ) : url ? (
          <iframe src={url} title={`Resume of ${label}`} className="size-full" />
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Opening the resume…
          </p>
        )}
      </div>
    </div>
  );
}

/** The API needs the session token, so the file is fetched here and shown from a blob URL. */
function useResumePdf(jobId: string, candidateId: string, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    api.jobs
      .resumeFile(jobId, candidateId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setUrl(objectUrl);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setUrl(null);
      setError(null);
    };
  }, [jobId, candidateId, enabled]);
  return { url, error };
}
