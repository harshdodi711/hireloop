"use client";

import { ShieldAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Avatar } from "@/components/hl/avatar";
import { StageBadge } from "@/components/hl/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCandidateDetail } from "@/lib/api/hooks";

import { useCandidateLabel } from "./candidate-names";
import { EvidenceTab, GithubTab, QuestionsTab, ResumeTab, ScoreSummary } from "./evidence";
import { ResumeFileButton } from "./resume-file";

type PanelTab = "evidence" | "resume" | "github" | "interview";

/**
 * Everything about one candidate: how well they match, why (with quotes), the resume with the
 * quotes highlighted, GitHub and interview questions. Used inline in the Candidates view and
 * inside the drawer opened from the Approvals tab.
 */
export function CandidatePanel({ jobId, candidateId }: { jobId: string; candidateId: string }) {
  return <PanelBody key={candidateId} jobId={jobId} candidateId={candidateId} />;
}

function PanelBody({ jobId, candidateId }: { jobId: string; candidateId: string }) {
  const label = useCandidateLabel();
  const { data: detail, isPending, error } = useCandidateDetail(jobId, candidateId);
  const [tab, setTab] = useState<PanelTab>("evidence");
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const show = (key: string, source: "resume" | "github") => {
    setActiveKey(key);
    setTab(source);
  };

  if (error) return <p className="p-4 text-sm text-destructive">{error.message}</p>;
  if (isPending) {
    return (
      <div className="space-y-3 p-4" aria-busy>
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4 sm:p-5">
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <Avatar label={label(candidateId)} className="size-11 text-sm" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold tracking-tight">{label(candidateId)}</h2>
            <StageBadge stage={detail.stage} />
          </div>
          <ResumeFileButton jobId={jobId} candidateId={candidateId} filename={detail.filename} hasFile={detail.has_file} />
        </div>
        {detail.flags.includes("hidden_text_removed") && (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Hidden text was found in this resume and removed before scoring. It may have been an attempt to manipulate
            the AI.
          </p>
        )}
        {detail.flags.includes("critic_adjusted") && (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-xs text-warning">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            The quote checker lowered one or more scores because the quotes did not fully back them. The reason is shown
            under each lowered score.
          </p>
        )}
      </header>

      <ScoreSummary detail={detail} />

      <Tabs value={tab} onValueChange={(v) => setTab(v as PanelTab)}>
        <TabsList variant="line" className="h-9 w-full justify-start overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsTrigger value="evidence" className="flex-none px-3">
            Why this score
          </TabsTrigger>
          <TabsTrigger value="resume" className="flex-none px-3">
            Resume
          </TabsTrigger>
          <TabsTrigger value="github" className="flex-none px-3">
            GitHub
          </TabsTrigger>
          <TabsTrigger value="interview" className="flex-none px-3">
            Interview questions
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
  );
}
