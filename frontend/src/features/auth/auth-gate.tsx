"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { ApiError, api } from "@/lib/api/client";

/**
 * Shows the app only to a signed-in recruiter. The server is the authority: `/auth/me` answers
 * 401 without a valid token (and succeeds without one when the API runs with login turned off).
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const onLogin = pathname === "/login";
  const me = useQuery({ queryKey: ["me"], queryFn: api.auth.me, retry: false, enabled: !onLogin });
  const signedOut = me.error instanceof ApiError && me.error.status === 401;

  useEffect(() => {
    if (signedOut && !onLogin) router.replace("/login");
  }, [signedOut, onLogin, router]);

  if (onLogin) return <>{children}</>;
  if (me.isSuccess) {
    return (
      <AppShell email={me.data.email} canSignOut={me.data.auth_enabled}>
        {children}
      </AppShell>
    );
  }
  if (me.isError && !signedOut) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {me.error.message}
      </div>
    );
  }
  return <SessionCheck />;
}

/** Shown while the session is checked, and as the layout's Suspense fallback before the URL is known. */
export function SessionCheck() {
  return (
    <div className="flex h-full items-center justify-center" role="status" aria-label="Checking your session">
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
    </div>
  );
}
