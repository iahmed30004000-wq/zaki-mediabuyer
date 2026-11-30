"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { WORLD_POLL_MS, type WorldAnswer, type WorldSnapshot } from "@/core/world";
import { callJson } from "@/lib/call";

/** The snapshot of the world, asked for every 5 s, and ONLY while the tab is seen: a hidden tab asks for nothing, and asks once the moment it is seen again (the page was given the first one). Owned by Phase 0. */
export function useWorld(initial: WorldSnapshot, enabled = true): WorldSnapshot {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void qc.refetchQueries({ queryKey: ["world"], type: "active" });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [qc, enabled]);
  const { data } = useQuery({
    queryKey: ["world"],
    queryFn: async () => {
      const r = await callJson<WorldAnswer>("/api/world", { cache: "no-store" });
      if (!r.ok || !r.data?.world) throw new Error(r.error ?? "ما قدرنا نقرا العالم");
      return r.data.world;
    },
    enabled,
    initialData: initial,
    staleTime: WORLD_POLL_MS - 500,
    refetchInterval: WORLD_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
  });
  return data ?? initial;
}
