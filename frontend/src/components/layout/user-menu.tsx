"use client";

import { Popover } from "@base-ui/react/popover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { Avatar } from "@/components/hl/avatar";
import { api } from "@/lib/api/client";
import { clearToken } from "@/lib/auth";
import { cn } from "@/lib/utils";

function Row({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

function ApiRow() {
  const { data, isError } = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: 15000,
    retry: false,
  });
  const ok = data?.status === "ok" && data.database === "ok";
  return (
    <Row className="text-muted-foreground">
      <span
        className={cn(
          "mx-1.5 size-1.5 rounded-full",
          ok
            ? "bg-success"
            : isError
              ? "bg-destructive"
              : "bg-muted-foreground",
        )}
        aria-hidden
      />
      {ok ? "API connected" : isError ? "API unreachable" : "Checking API…"}
    </Row>
  );
}

function ThemeRow() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm font-medium hover:bg-accent"
    >
      {dark ? (
        <Sun className="size-4" aria-hidden />
      ) : (
        <Moon className="size-4" aria-hidden />
      )}
      {dark ? "Light theme" : "Dark theme"}
    </button>
  );
}

function SignOutRow() {
  const router = useRouter();
  const qc = useQueryClient();
  return (
    <button
      type="button"
      onClick={() => {
        clearToken();
        qc.clear();
        router.replace("/login");
      }}
      className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm font-medium hover:bg-accent"
    >
      <LogOut className="size-4" aria-hidden />
      Sign out
    </button>
  );
}

/** The profile card. Opens the settings that used to crowd the top bar. */
export function UserMenu({
  email,
  canSignOut,
  collapsed = false,
  compact = false,
  side = "top",
  align = "start",
}: {
  email: string;
  canSignOut: boolean;
  collapsed?: boolean;
  /** Avatar only, for the top bar on phones. */
  compact?: boolean;
  side?: "top" | "right" | "bottom";
  align?: "start" | "end";
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Account and settings"
        className={cn(
          "flex items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact
            ? "rounded-full"
            : cn(
                "w-full rounded-lg border bg-card transition-colors hover:bg-accent/50",
                collapsed ? "justify-center p-1.5" : "p-2.5",
              ),
        )}
      >
        <Avatar label={email || "You"} className="size-8" />
        {!compact && !collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {email || "Recruiter"}
            </span>
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side={side}
          align={align}
          sideOffset={8}
          className="z-50"
        >
          <Popover.Popup className="w-72 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none">
            <ThemeRow />
            <div className="my-1 border-t" />
            <ApiRow />
            {canSignOut && <SignOutRow />}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
