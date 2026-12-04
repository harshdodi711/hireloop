"use client";

import { Download, ExternalLink, FileText, Loader2, ShieldAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";

import { useNamesHidden } from "./candidate-names";

/**
 * "View original PDF". The original shows the candidate's name, photo and contacts, so in a job
 * that hides names the recruiter confirms first: blind review stays a deliberate choice.
 */
export function ResumeFileButton({
  jobId,
  candidateId,
  filename,
  hasFile,
}: {
  jobId: string;
  candidateId: string;
  filename: string | null;
  hasFile: boolean;
}) {
  const hidden = useNamesHidden();
  const [confirming, setConfirming] = useState(false);
  const [open, setOpen] = useState(false);

  if (!hasFile) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title="Uploaded before original files were kept. Upload it again to store it.">
        <FileText className="size-3.5" aria-hidden />
        Original PDF not stored
      </span>
    );
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => (hidden ? setConfirming(true) : setOpen(true))}>
        <FileText data-icon="inline-start" />
        View original PDF
      </Button>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-warning" aria-hidden />
              Reveal this candidate?
            </DialogTitle>
            <DialogDescription>
              This job hides names for blind review. The original PDF shows the candidate&apos;s name, contacts and possibly a photo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Keep it blind
            </Button>
            <Button
              onClick={() => {
                setConfirming(false);
                setOpen(true);
              }}
            >
              Show the PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {open && <Viewer jobId={jobId} candidateId={candidateId} filename={filename} onClose={() => setOpen(false)} />}
    </>
  );
}

function Viewer({
  jobId,
  candidateId,
  filename,
  onClose,
}: {
  jobId: string;
  candidateId: string;
  filename: string | null;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  // The API needs the session token, so the file is fetched here and shown from a blob URL.
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    api.jobs
      .resumeFile(jobId, candidateId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setUrl(objectUrl);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        toast.error("Could not open the PDF", { description: e.message });
        close.current();
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [jobId, candidateId]);

  const name = filename ?? "resume.pdf";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[90dvh] max-w-[min(64rem,calc(100vw-2rem))] flex-col gap-3 p-3 sm:max-w-[min(64rem,calc(100vw-2rem))] sm:p-4">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-8">
          <DialogTitle className="truncate text-sm">{name}</DialogTitle>
          {url && (
            <div className="flex shrink-0 gap-2">
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                <ExternalLink className="size-3.5" aria-hidden />
                New tab
              </a>
              <a href={url} download={name} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                <Download className="size-3.5" aria-hidden />
                Download
              </a>
            </div>
          )}
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border bg-muted/30">
          {url ? (
            <iframe src={url} title={`Resume: ${name}`} className="size-full" />
          ) : (
            <div className="flex size-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Loading the PDF…
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
