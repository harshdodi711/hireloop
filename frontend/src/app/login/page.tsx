import type { Metadata } from "next";

import { Page } from "@/components/hl/page";
import { Logo, LoopMark } from "@/components/layout/logo";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <Logo className="relative text-xl [&_svg]:text-primary-foreground" />
        <div className="absolute -right-40 -bottom-40 opacity-20 [&_svg]:h-[30rem] [&_svg]:w-[48rem]" aria-hidden>
          <LoopMark className="text-primary-foreground" />
        </div>
        <p className="relative max-w-md font-heading text-5xl leading-[1.05] font-semibold tracking-tight">Every score comes with the sentence that earned it.</p>
      </div>
      <Page className="flex min-h-dvh max-w-sm flex-col justify-center">
        <Logo className="mb-10 text-lg lg:hidden" />
        <h1 className="font-heading text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1.5 mb-7 text-sm text-muted-foreground">Pick up where the AI is waiting for you.</p>
        <LoginForm />
      </Page>
    </div>
  );
}
