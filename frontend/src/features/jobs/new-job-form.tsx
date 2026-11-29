"use client";

import { FileText, Loader2, UploadCloud, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api/client";
import { cn } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;
const MIN_DESCRIPTION = 20;

type Phase = "idle" | "creating" | "uploading";

export function NewJobForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [touched, setTouched] = useState(false);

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
  });

  const problems = {
    title: title.trim().length < 2 ? "Give the job a title." : null,
    description:
      description.trim().length < MIN_DESCRIPTION ? `Add at least ${MIN_DESCRIPTION} characters so the AI has enough to draft criteria from.` : null,
    files: files.length === 0 ? "Add at least one resume (PDF)." : null,
  };
  const valid = !problems.title && !problems.description && !problems.files;
  const busy = phase !== "idle";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!valid || busy) return;
    try {
      setPhase("creating");
      const job = await api.jobs.create({ title: title.trim(), description: description.trim() });
      setPhase("uploading");
      const result = await api.jobs.uploadResumes(job.id, files);
      if (result.errors.length > 0) {
        toast.warning(`${result.errors.length} resume${result.errors.length === 1 ? "" : "s"} could not be read`, {
          description: result.errors.map((x) => `${x.filename}: ${x.error}`).join("\n"),
        });
      }
      toast.success(`${result.ingested.length} resume${result.ingested.length === 1 ? "" : "s"} added`);
      router.push(`/jobs/${job.id}`);
    } catch (err) {
      setPhase("idle");
      toast.error("Could not create the job", { description: (err as Error).message });
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="title">Job title</Label>
        <Input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Senior Backend Engineer"
          disabled={busy}
          aria-invalid={touched && !!problems.title}
        />
        {touched && problems.title && <p className="text-xs text-destructive">{problems.title}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description">Job description</Label>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={9}
          placeholder="What the role does, what is required, what is nice to have. The AI drafts the criteria it scores candidates on from this."
          disabled={busy}
          aria-invalid={touched && !!problems.description}
        />
        {touched && problems.description && <p className="text-xs text-destructive">{problems.description}</p>}
      </div>

      <div className="space-y-1.5">
        <Label>Resumes</Label>
        <div
          {...getRootProps()}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-dashed px-6 py-8 text-center transition-colors",
            isDragActive ? "border-primary bg-accent" : "hover:bg-muted/50",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <input {...getInputProps()} aria-label="Upload resumes" />
          <UploadCloud className="size-6 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{isDragActive ? "Drop the PDFs here" : "Drag PDFs here, or click to choose"}</p>
          <p className="text-xs text-muted-foreground">PDF only, up to 5 MB each. Names and contact details are removed before scoring.</p>
        </div>
        {rejected.length > 0 && (
          <ul className="space-y-0.5 text-xs text-destructive">
            {rejected.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {touched && problems.files && <p className="text-xs text-destructive">{problems.files}</p>}

        {files.length > 0 && (
          <ul className="mt-2 max-h-56 divide-y overflow-y-auto rounded-lg border">
            {files.map((f) => (
              <li key={`${f.name}:${f.size}`} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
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
        )}
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
          {phase === "creating" ? "Creating job…" : phase === "uploading" ? `Uploading ${files.length} resumes…` : "Create job"}
        </Button>
        <p className="text-xs text-muted-foreground">Nothing is scored until you press Start screening on the next page.</p>
      </div>
    </form>
  );
}
