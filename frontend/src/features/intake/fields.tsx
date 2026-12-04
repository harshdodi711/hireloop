"use client";

import { Check, CircleAlert, Plus, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";

import { Hint } from "@/components/hl/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Marks a value the AI inferred rather than read. Click to accept it as is. */
export function Suggested({ show, onConfirm }: { show: boolean; onConfirm?: () => void }) {
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={onConfirm}
      title="AI-inferred. Click to accept."
      className="group/sugg inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-dashed border-ai-border bg-ai-soft px-2 text-2xs font-medium text-ai transition-colors hover:border-solid hover:border-ai hover:bg-ai hover:text-background"
    >
      <Sparkles className="size-3 group-hover/sugg:hidden" aria-hidden />
      <Check className="hidden size-3 group-hover/sugg:block" aria-hidden />
      <span className="group-hover/sugg:hidden">AI suggested</span>
      <span className="hidden group-hover/sugg:inline">Accept</span>
    </button>
  );
}

/** Dashed periwinkle outline around a value the AI inferred. */
export const inferredRing = "rounded-lg outline-1 outline-offset-2 outline-dashed outline-ai-border";

export function Field({
  label,
  htmlFor,
  hint,
  suggested,
  onConfirm,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  suggested?: boolean;
  onConfirm?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex min-h-5 items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1">
          <Label htmlFor={htmlFor}>{label}</Label>
          {hint && <Hint label={`About ${label}`}>{hint}</Hint>}
        </span>
        <Suggested show={!!suggested} onConfirm={onConfirm} />
      </div>
      <div className={cn(suggested && inferredRing)}>{children}</div>
    </div>
  );
}

export function NativeSelect({
  className,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm capitalize outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}

/** Pill-style radio group. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-lg border bg-muted/40 p-0.5 sm:w-auto">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 flex-1 rounded-md px-3 text-sm font-medium transition-colors sm:min-w-24 sm:flex-none",
            value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Integer input where empty means "no limit" (null). */
export function NumberField({
  id,
  value,
  onChange,
  min = 0,
  max = 365,
  placeholder,
  nullable,
}: {
  id?: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  placeholder?: string;
  nullable?: boolean;
}) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={value ?? ""}
      placeholder={placeholder}
      className="h-9"
      onChange={(e) => {
        const raw = e.target.value;
        if (raw === "") return onChange(nullable ? null : min);
        const n = Math.max(min, Math.min(max, Math.round(Number(raw))));
        if (!Number.isNaN(n)) onChange(n);
      }}
    />
  );
}

/** Free-text tags: type and press Enter or comma. */
export function TagInput({
  id,
  values,
  onChange,
  placeholder,
}: {
  id?: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean)
      .filter((p) => !values.some((v) => v.toLowerCase() === p.toLowerCase()));
    if (parts.length) onChange([...values, ...parts]);
    setDraft("");
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input px-2 py-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30">
      {values.map((v) => (
        <span key={v} className="inline-flex h-6 items-center gap-1 rounded-md bg-muted px-2 text-xs font-medium">
          {v}
          <button
            type="button"
            aria-label={`Remove ${v}`}
            onClick={() => onChange(values.filter((x) => x !== v))}
            className="rounded-sm text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" aria-hidden />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !draft && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={add}
        placeholder={values.length ? "" : placeholder}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

export function AddButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground"
    >
      <Plus className="size-3.5" aria-hidden />
      {children}
    </button>
  );
}

/** A blocking problem, shown right under the field it belongs to. Locking waits until it is fixed. */
export function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-1.5 flex items-center gap-1.5 text-xs text-destructive">
      <CircleAlert className="size-3.5 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

export function Card({
  title,
  description,
  aside,
  children,
  className,
}: {
  title: string;
  description?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card/60 p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold">
          {title}
          {description && <Hint label={`About ${title}`}>{description}</Hint>}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}
