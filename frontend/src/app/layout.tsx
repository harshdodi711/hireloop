import type { Metadata } from "next";
import { Funnel_Display, Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";

import { AuthGate, SessionCheck } from "@/features/auth/auth-gate";

import "./globals.css";
import { Providers } from "./providers";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const funnel = Funnel_Display({ variable: "--font-funnel", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "HireLoop", template: "%s · HireLoop" },
  description: "Evidence-cited candidate screening with a recruiter in the loop.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${funnel.variable} h-full`} suppressHydrationWarning>
      <body className="h-full">
        <Providers>
          {/* AuthGate reads the URL, which a dynamic route (e.g. /jobs/[id]) only knows at request time. */}
          <Suspense fallback={<SessionCheck />}>
            <AuthGate>{children}</AuthGate>
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
