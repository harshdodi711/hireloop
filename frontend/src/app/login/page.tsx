import type { Metadata } from "next";

import { Canvas } from "@/components/hl/ornaments";
import { Logo } from "@/components/layout/logo";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden p-4">
      <Canvas className="h-full" />
      <div className="surface relative w-full max-w-sm rounded-2xl p-7 shadow-xl shadow-primary/5">
        <Logo className="text-lg" />
        <h1 className="mt-5 text-xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">
          Review rubrics, shortlists and emails before anything happens.
        </p>
        <LoginForm />
      </div>
    </div>
  );
}
