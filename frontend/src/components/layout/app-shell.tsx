import { Suspense, type ReactNode } from "react";

import { Canvas } from "@/components/hl/ornaments";

import { MobileNav, Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell({
  children,
  email,
  canSignOut,
}: {
  children: ReactNode;
  email: string;
  canSignOut: boolean;
}) {
  return (
    <div className="flex h-full">
      <Suspense
        fallback={
          <div className="hidden w-60 shrink-0 border-r bg-sidebar md:block" />
        }
      >
        <Sidebar email={email} canSignOut={canSignOut} />
      </Suspense>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <Canvas />
        <Topbar email={email} canSignOut={canSignOut} />
        <main className="relative min-h-0 flex-1 overflow-y-auto pb-16 md:pb-0">
          {children}
        </main>
      </div>
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </div>
  );
}
