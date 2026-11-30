"use client";

import { useQuery } from "@tanstack/react-query";
import { WORLD_POLL_MS, type WorldAnswer, type WorldSnapshot } from "@/core/world";
import { callJson } from "@/lib/call";

/** The snapshot of the world, asked for every 3 s while the tab is open (the page was given the first one). Owned by Phase 0. */
export function useWorld(initial: WorldSnapshot, enabled = true): WorldSnapshot {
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
  });
  return data ?? initial;
}
