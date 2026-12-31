"use client";

import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** One of a few choices. The selected background slides to the new choice. */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode }[];
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className={cn("inline-flex h-8 items-center rounded-lg border bg-card p-0.5", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative h-full rounded-md px-3 text-xs font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              on ? "text-accent-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {on && (
              <motion.span layoutId={id} className="absolute inset-0 rounded-md bg-accent" transition={{ type: "spring", stiffness: 500, damping: 38 }} />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 w-full rounded-lg border bg-card pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
    </div>
  );
}

export function Picker({ value, onChange, label, children, className }: { value: string; onChange: (v: string) => void; label: string; children: ReactNode; className?: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className={cn("h-8 max-w-56 rounded-lg border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      {children}
    </select>
  );
}

export interface Sort<K extends string> {
  key: K;
  desc: boolean;
}

/** A column heading that sorts. The first click uses the direction that is useful for the column. */
export function SortHead<K extends string>({
  id,
  sort,
  onSort,
  startDesc = false,
  compact = false,
  children,
  className,
  title,
}: {
  id: K;
  sort: Sort<K>;
  onSort: (s: Sort<K>) => void;
  startDesc?: boolean;
  /** Keep no room for the arrow until this column sorts: for many narrow columns. */
  compact?: boolean;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  const on = sort.key === id;
  const Icon = sort.desc ? ArrowDown : ArrowUp;
  return (
    <TableHead className={className} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        title={title}
        onClick={() => onSort({ key: id, desc: on ? !sort.desc : startDesc })}
        className={cn(
          "inline-flex items-center gap-1 rounded-sm text-xs font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          on ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {children}
        <Icon className={cn("size-3 shrink-0", !on && (compact ? "hidden" : "invisible"))} aria-hidden />
      </button>
    </TableHead>
  );
}
