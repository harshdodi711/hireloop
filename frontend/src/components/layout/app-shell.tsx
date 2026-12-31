import { Suspense, type ReactNode } from "react";

import { MobileNav, Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell({ children, email, canSignOut }: { children: ReactNode; email: string; canSignOut: boolean }) {
  return (
    <div className="flex h-full">
      <Suspense fallback={<div className="hidden w-60 shrink-0 border-r bg-sidebar md:block" />}>
        <Sidebar email={email} canSignOut={canSignOut} />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar email={email} canSignOut={canSignOut} />
        <main className="relative min-h-0 flex-1 overflow-x-clip overflow-y-auto pb-20 md:pb-0">{children}</main>
      </div>
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </div>
  );
}
