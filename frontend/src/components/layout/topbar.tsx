"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";

import { useJob } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

import { CommandMenu, useCommandShortcut } from "./command-menu";
import { Logo } from "./logo";
import { ModelBadge } from "./model-badge";
import { UsageMeter } from "./usage-meter";
import { UserMenu } from "./user-menu";

function JobName({ id }: { id: string }) {
  const { data } = useJob(id);
  return <span className="max-w-56 truncate">{data?.title ?? "Job"}</span>;
}

/** Where you are, with the real job name. Earlier parts are links, so going back is one click. */
function Crumbs() {
  const path = usePathname();
  const crumbs: { label: React.ReactNode; href?: string }[] = [];
  if (path === "/") crumbs.push({ label: "Dashboard" });
  else if (path.startsWith("/approvals")) crumbs.push({ label: "Approvals" });
  else if (path.startsWith("/analytics")) crumbs.push({ label: "Insights" });
  else if (path.startsWith("/jobs")) {
    const id = path.split("/")[2];
    crumbs.push({
      label: "Jobs",
      href: path === "/jobs" ? undefined : "/jobs",
    });
    if (id === "new") crumbs.push({ label: "New job" });
    else if (id) crumbs.push({ label: <JobName id={id} /> });
  }
  return (
    <nav
      aria-label="Breadcrumb"
      className="hidden min-w-0 items-center gap-1.5 text-sm md:flex"
    >
      {crumbs.map((c, i) => (
        <span
          key={i}
          className={cn(
            "flex min-w-0 items-center gap-1.5",
            i === crumbs.length - 1 ? "font-medium" : "text-muted-foreground",
          )}
        >
          {i > 0 && (
            <span aria-hidden className="text-muted-foreground/50">
              /
            </span>
          )}
          {c.href ? (
            <Link
              href={c.href}
              className="hover:text-foreground hover:underline"
            >
              {c.label}
            </Link>
          ) : (
            c.label
          )}
        </span>
      ))}
    </nav>
  );
}

function SearchButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Search"
      className="flex h-8 items-center gap-2 rounded-lg border bg-card px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground sm:w-64 lg:w-80"
    >
      <Search className="size-3.5" aria-hidden />
      <span className="hidden flex-1 text-left sm:inline">Search</span>
      <kbd className="num hidden rounded border px-1 text-2xs sm:inline">
        Ctrl K
      </kbd>
    </button>
  );
}

export function Topbar({
  email,
  canSignOut,
}: {
  email: string;
  canSignOut: boolean;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const toggle = useCallback(() => setSearchOpen((o) => !o), []);
  useCommandShortcut(toggle);
  return (
    <header className="sticky top-0 z-20 grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b bg-background/70 px-4 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center">
        <div className="md:hidden">
          <Logo />
        </div>
        <Crumbs />
      </div>
      <CommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
      <SearchButton onClick={toggle} />
      <div className="flex items-center justify-end gap-3">
        <ModelBadge />
        <UsageMeter />
        <div className="md:hidden">
          <UserMenu
            email={email}
            canSignOut={canSignOut}
            compact
            side="bottom"
            align="end"
          />
        </div>
      </div>
    </header>
  );
}
