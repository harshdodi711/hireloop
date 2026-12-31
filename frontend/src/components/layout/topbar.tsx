"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";

import { BACK } from "@/components/hl/motion";
import { useJob } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { CommandMenu, useCommandShortcut } from "./command-menu";
import { Logo } from "./logo";
import { ModelBadge } from "./model-badge";
import { ALL_PAGES, isActive } from "./nav";
import { ThemeToggle } from "./theme-toggle";
import { UsageMeter } from "./usage-meter";
import { UserMenu } from "./user-menu";

const JOB_PAGES: Record<string, string> = {
  candidates: "Candidate",
  compare: "Compare",
  shortlist: "Shortlist",
  insights: "Insights",
  criteria: "Criteria",
  interviews: "Interviews",
  activity: "Activity",
  usage: "AI usage",
};

function JobName({ id }: { id: string }) {
  const { data } = useJob(id);
  return <span className="max-w-64 truncate">{data?.title ?? "Job"}</span>;
}

/** Where you are, with the real job name. Earlier parts are links, so going back is one click. */
function Crumbs() {
  const path = usePathname();
  const [, , id, page] = path.split("/");
  const place = ALL_PAGES.find((i) => isActive(i.href, path));
  const inJob = path.startsWith("/jobs/") && id;
  const crumbs: { key: string; label: React.ReactNode; href?: string }[] = [
    { key: "place", label: place?.label ?? "HireLoop", href: inJob ? "/jobs" : undefined },
  ];
  if (inJob && id === "new") crumbs.push({ key: "new", label: "New job" });
  else if (inJob) {
    crumbs.push({ key: id, label: <JobName id={id} />, href: page ? `/jobs/${id}` : undefined });
    if (page) crumbs.push({ key: page, label: JOB_PAGES[page] ?? page });
  }
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-sm md:flex">
      {crumbs.map((c, i) => (
        <span key={c.key} className={cn("flex min-w-0 items-center gap-1", i < crumbs.length - 1 && "text-muted-foreground")}>
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />}
          {c.href ? (
            <Link href={c.href} transitionTypes={BACK} className="truncate rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              {c.label}
            </Link>
          ) : (
            <span className="truncate font-medium" aria-current="page">
              {c.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Topbar({ email, canSignOut }: { email: string; canSignOut: boolean }) {
  const [searchOpen, setSearchOpen] = useState(false);
  const toggle = useCallback(() => setSearchOpen((o) => !o), []);
  useCommandShortcut(toggle);
  return (
    <header
      data-print="hide"
      style={{ viewTransitionName: "app-topbar" }}
      className="z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b bg-background px-4 sm:px-8"
    >
      <div className="flex min-w-0 items-center">
        <div className="md:hidden">
          <Logo />
        </div>
        <Crumbs />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ModelBadge />
        <UsageMeter />
        <button
          type="button"
          onClick={toggle}
          aria-label="Search"
          className="flex h-8 items-center gap-2 rounded-lg border bg-card px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:border-ring hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:w-44"
        >
          <Search className="size-3.5" aria-hidden />
          <span className="hidden flex-1 text-left sm:inline">Search</span>
          <kbd className="hidden text-2xs sm:inline">Ctrl K</kbd>
        </button>
        <ThemeToggle />
        <div className="md:hidden">
          <UserMenu email={email} canSignOut={canSignOut} compact side="bottom" align="end" />
        </div>
      </div>
      <CommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
