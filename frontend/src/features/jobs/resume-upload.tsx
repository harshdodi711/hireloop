"use client";

import { useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, Play, UploadCloud, X } from "lucide-react";
import { useCallback, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { jobKeys } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;

/** Step 2: bulk resume ingestion, then start screening against the locked rubric. */
export function ResumeUpload({ jobId, onStarted }: { jobId: string; onStarted?: () => void }) {
  const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [phase, setPhase] = useState<"idle" | "uploading" | "starting">("idle");
  const busy = phase !== "idle";

  const onDrop = useCallback((accepted: File[], rejections: FileRejection[]) => {
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      return [...prev, ...accepted.filter((f) => !seen.has(`${f.name}:${f.size}`))];
    });
    setRejected(rejections.map((r) => `${r.file.name}: ${r.errors[0]?.message ?? "not accepted"}`));
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    maxSize: MAX_BYTES,
    disabled: busy,
  });

  async function submit() {
    if (!files.length || busy) return;
    try {
      setPhase("uploading");
      const result = await api.jobs.uploadResumes(jobId, files);
      if (result.errors.length > 0) {
        toast.warning(`${result.errors.length} resume${result.errors.length === 1 ? "" : "s"} could not be read`, {
          description: result.errors.map((x) => `${x.filename}: ${x.error}`).join("\n"),
        });
      }
      if (result.ingested.length === 0) {
        setPhase("idle");
        return;
      }
      setPhase("starting");
      await api.pipeline.start(jobId);
      toast.success(`${result.ingested.length} resume${result.ingested.length === 1 ? "" : "s"} added. Screening started.`);
      jobKeys(jobId).forEach((k) => qc.invalidateQueries({ queryKey: k }));
      setFiles([]);
      onStarted?.();
    } catch (err) {
      toast.error("Could not upload the resumes", { description: (err as Error).message });
    } finally {
      setPhase("idle");
    }
  }

  const totalKb = Math.round(files.reduce((n, f) => n + f.size, 0) / 1024);

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          isDragActive ? "border-primary bg-accent" : "bg-muted/30 hover:border-primary/40 hover:bg-muted/50",
          busy && "pointer-events-none opacity-60",
        )}
      >
        <input {...getInputProps()} aria-label="Upload resumes" />
        <span className="flex size-11 items-center justify-center rounded-xl bg-ai-soft text-ai">
          <UploadCloud className="size-5" aria-hidden />
        </span>
        <p className="text-sm font-medium">{isDragActive ? "Drop the PDFs here" : "Drag and drop resumes, or click to browse"}</p>
        <p className="text-xs text-muted-foreground">PDF only, up to 5 MB each. Names and contact details are removed before scoring.</p>
      </div>
      {rejected.length > 0 && (
        <ul className="space-y-0.5 text-xs text-destructive">
          {rejected.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              <span className="num font-medium text-foreground">{files.length}</span> resume{files.length === 1 ? "" : "s"} ·{" "}
              <span className="num">{totalKb >= 1024 ? `${(totalKb / 1024).toFixed(1)} MB` : `${totalKb} KB`}</span>
            </span>
            <button type="button" onClick={() => setFiles([])} disabled={busy} className="font-medium hover:text-foreground hover:underline">
              Clear all
            </button>
          </div>
          <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border bg-background">
            {files.map((f) => (
              <li key={`${f.name}:${f.size}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-destructive/10 text-destructive">
                  <FileText className="size-3.5" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="num text-xs text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  className="rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => setFiles((prev) => prev.filter((x) => x !== f))}
                  disabled={busy}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex justify-end">
        <Button onClick={submit} disabled={busy || files.length === 0}>
          {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Play data-icon="inline-start" />}
          {phase === "uploading" ? `Uploading ${files.length}…` : phase === "starting" ? "Starting screening…" : files.length ? `Upload ${files.length} & start screening` : "Upload & start screening"}
        </Button>
      </div>
    </div>
  );
}
