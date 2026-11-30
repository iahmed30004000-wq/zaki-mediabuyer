"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BellItem } from "@/core/bell";
import { callJson } from "@/lib/call";
import { setBadge } from "@/lib/push-client";

interface BellData {
  unread: number;
  items: BellItem[];
}

const KEY = ["bell"] as const;

async function fetchBell(): Promise<BellData> {
  const r = await callJson<BellData>("/api/notifications", { cache: "no-store" });
  if (!r.ok || !r.data) throw new Error(r.error ?? "ما قدرنا نقرا الإشعارات");
  return r.data;
}

/**
 * THE BELL's data (docs/rebuild-v6/02-screens.md §7): the last 30 notices of the person and the number not read yet. It asks every 60 seconds while the tab is visible. A notice is the person's own; the panel
 * only reads and marks — it sends nothing.
 */
export function useBell() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: fetchBell, staleTime: 20_000, refetchInterval: 60_000, refetchIntervalInBackground: false });
  const markAll = useMutation({
    mutationFn: async () => {
      const r = await callJson("/api/notifications/read", { method: "POST", body: {} });
      if (!r.ok) throw new Error(r.error ?? "ما انعلّمت");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  const unread = q.data?.unread ?? 0;
  // the number on the app's icon, where the phone can show one (05-notify.md §6)
  useEffect(() => {
    if (q.data) setBadge(q.data.unread);
  }, [q.data]);
  return { unread, items: q.data?.items ?? null, isError: q.isError, markAll: () => markAll.mutate(), marking: markAll.isPending, markError: markAll.isError ? (markAll.error instanceof Error ? markAll.error.message : "ما انعلّمت") : null };
}
