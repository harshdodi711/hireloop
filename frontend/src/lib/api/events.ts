"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { getToken } from "@/lib/auth";

import { API_URL } from "./client";
import { jobKeys } from "./hooks";
import type { Snapshot } from "./types";

/**
 * Live view of one job's run over server-sent events.
 *
 * Each snapshot is compared by the server, so a message means something changed. We keep the
 * latest snapshot for the workflow view and refetch the data queries the change may affect.
 */
export function useJobEvents(jobId: string) {
  const qc = useQueryClient();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const source = new EventSource(
      // EventSource cannot set headers, so the token travels in the query string.
      `${API_URL}/jobs/${jobId}/events?token=${encodeURIComponent(getToken() ?? "")}`,
    );
    source.onopen = () => setLive(true);
    source.onerror = () => setLive(false); // EventSource reconnects by itself
    source.onmessage = (event) => {
      setSnapshot(JSON.parse(event.data) as Snapshot);
      jobKeys(jobId).forEach((k) => qc.invalidateQueries({ queryKey: k }));
    };
    return () => source.close();
  }, [jobId, qc]);

  return { snapshot, live };
}
