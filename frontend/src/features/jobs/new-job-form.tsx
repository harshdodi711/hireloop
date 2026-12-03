"use client";

import { Check, FileText, Loader2, Sparkles, UploadCloud, X } from "lucide-react";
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

const TEMPLATE = `About the role
We are hiring a Senior Backend Engineer to build and scale our core APIs.

What you will do
- Design and ship backend services in Python
- Own reliability, performance and cost of what you build

Required
- 5+ years of backend experience
- Strong Python and PostgreSQL
- Experience running services in the cloud

Nice to have
- Kafka or similar event systems
- Mentoring other engineers`;

const NEXT = [
  { title: "Review the criteria", body: "The AI drafts what it will score on. You edit and approve it." },
  { title: "The AI scores every resume", body: "Each score is backed by a quote from the resume." },
  { title: "You decide", body: "Approve the shortlist and every email before anything is sent." },
];

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="num mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
          {n}
        </span>
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <div className="space-y-4 sm:pl-9">{children}</div>
    </section>
  );
}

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

  const totalKb = Math.round(files.reduce((n, f) => n + f.size, 0) / 1024);
  const descLen = description.trim().length;

  return (
    <form onSubmit={submit} noValidate className="grid items-start gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="surface min-w-0 rounded-xl">
        <div className="space-y-8 p-5 sm:p-6">
          <Section n={1} title="The role" hint="The AI drafts its scoring criteria from this.">
            <div className="space-y-1.5">
              <Label htmlFor="title">Job title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Senior Backend Engineer"
                disabled={busy}
                aria-invalid={touched && !!problems.title}
                className="h-10"
              />
              {touched && problems.title && <p className="text-xs text-destructive">{problems.title}</p>}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="description">Job description</Label>
                {!description && (
                  <button
                    type="button"
                    onClick={() => setDescription(TEMPLATE)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    <Sparkles className="size-3" aria-hidden />
                    Start from a template
                  </button>
                )}
              </div>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={10}
                placeholder="What the role does, what is required, what is nice to have."
                disabled={busy}
                aria-invalid={touched && !!problems.description}
              />
              <div className="flex items-start justify-between gap-3">
                {touched && problems.description ? (
                  <p className="text-xs text-destructive">{problems.description}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">Required skills and nice-to-haves work best as short lists.</p>
                )}
                <span className={cn("num shrink-0 text-xs", descLen >= MIN_DESCRIPTION ? "text-success" : "text-muted-foreground")}>
                  {descLen >= MIN_DESCRIPTION && <Check className="mr-0.5 inline size-3" aria-hidden />}
                  {descLen} chars
                </span>
              </div>
            </div>
          </Section>

          <Section n={2} title="Resumes" hint="PDF only, up to 5 MB each. Names and contact details are removed before scoring.">
            <div
              {...getRootProps()}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors",
                isDragActive ? "border-primary bg-accent" : "bg-muted/30 hover:border-primary/40 hover:bg-muted/50",
                touched && problems.files && "border-destructive/50",
                busy && "pointer-events-none opacity-60",
              )}
            >
              <input {...getInputProps()} aria-label="Upload resumes" />
              <span className="flex size-11 items-center justify-center rounded-xl bg-ai-soft text-ai">
                <UploadCloud className="size-5" aria-hidden />
              </span>
              <p className="text-sm font-medium">{isDragActive ? "Drop the PDFs here" : "Drag and drop resumes, or click to browse"}</p>
              <p className="text-xs text-muted-foreground">You can add many at once.</p>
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
                <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border bg-background">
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
          </Section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t bg-muted/30 px-5 py-4 sm:px-6">
          <p className="text-xs text-muted-foreground">Nothing is scored until you press Start screening on the next page.</p>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="animate-spin" data-icon="inline-start" />}
            {phase === "creating" ? "Creating job…" : phase === "uploading" ? `Uploading ${files.length} resumes…` : "Create job"}
          </Button>
        </div>
      </div>

      <aside className="surface rounded-xl p-5 lg:sticky lg:top-6" aria-label="What happens next">
        <h2 className="text-sm font-semibold">What happens next</h2>
        <ol className="mt-4 space-y-4">
          {NEXT.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="num flex size-6 shrink-0 items-center justify-center rounded-full border text-xs text-muted-foreground">{i + 1}</span>
              <div>
                <p className="text-sm font-medium">{step.title}</p>
                <p className="text-xs text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </aside>
    </form>
  );
}
