"use client";

import { ShieldAlert } from "lucide-react";
import { useState } from "react";

import { StageBadge } from "@/components/hl/status-badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCandidateDetail } from "@/lib/api/hooks";

import { useCandidateLabel } from "./candidate-names";
import { EvidenceTab, GithubTab, QuestionsTab, ResumeTab, ScoreSummary } from "./evidence";

type DrawerTab = "evidence" | "resume" | "github" | "interview";

export function CandidateDrawer({
  jobId,
  candidateId,
  onClose,
}: {
  jobId: string;
  candidateId: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={candidateId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {candidateId && <DrawerBody key={candidateId} jobId={jobId} candidateId={candidateId} />}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({ jobId, candidateId }: { jobId: string; candidateId: string }) {
  const label = useCandidateLabel();
  const { data: detail, isPending, error } = useCandidateDetail(jobId, candidateId);
  const [tab, setTab] = useState<DrawerTab>("evidence");
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const show = (key: string, source: "resume" | "github") => {
    setActiveKey(key);
    setTab(source);
  };

  return (
    <>
      <SheetHeader className="border-b pb-4">
        <SheetTitle className="flex items-center gap-3 text-lg">
          {label(candidateId)}
          {detail && <StageBadge stage={detail.stage} />}
        </SheetTitle>
        <SheetDescription className="sr-only">Score breakdown, resume evidence, GitHub and interview questions</SheetDescription>
        {detail?.flags.includes("hidden_text_removed") && (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Hidden text was found in this resume and removed before scoring. It may have been an attempt to
            manipulate the AI.
          </p>
        )}
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error && <p className="text-sm text-destructive">{error.message}</p>}
        {isPending && (
          <div className="space-y-3" aria-busy>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}
        {detail && (
          <div className="space-y-5">
            <ScoreSummary detail={detail} />
            <Tabs value={tab} onValueChange={(v) => setTab(v as DrawerTab)}>
              <TabsList variant="line" className="h-9 w-full justify-start border-b">
                <TabsTrigger value="evidence" className="flex-none px-3">
                  Evidence
                </TabsTrigger>
                <TabsTrigger value="resume" className="flex-none px-3">
                  Resume
                </TabsTrigger>
                <TabsTrigger value="github" className="flex-none px-3">
                  GitHub
                </TabsTrigger>
                <TabsTrigger value="interview" className="flex-none px-3">
                  Interview
                </TabsTrigger>
              </TabsList>
              <TabsContent value="evidence" className="pt-3">
                <EvidenceTab detail={detail} onShow={show} />
              </TabsContent>
              <TabsContent value="resume" className="pt-3">
                <ResumeTab detail={detail} activeKey={activeKey} />
              </TabsContent>
              <TabsContent value="github" className="pt-3">
                <GithubTab detail={detail} />
              </TabsContent>
              <TabsContent value="interview" className="pt-3">
                <QuestionsTab detail={detail} />
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </>
  );
}
