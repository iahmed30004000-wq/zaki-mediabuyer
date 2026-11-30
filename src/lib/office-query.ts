import type { OfficeView } from "@/core/office";
import { OFFICE_KEY, OFFICE_STALE_MS, officeRefetchInterval } from "@/core/office-poll";
import { callJson } from "./call";

/** What `GET /api/office` says right now. */
export async function fetchOffice(): Promise<OfficeView> {
  const r = await callJson<OfficeView>("/api/office", { cache: "no-store" });
  if (!r.ok || !r.data) throw new Error(r.error ?? "ما قدرنا نقرا المكتب");
  return r.data;
}

/** The query of the office (LEGO S2a): 5 s while the tab is seen (the same as the world), none while it is hidden; `followWorld` = the world's answer feeds it, so it never asks by itself. */
export function officeQueryOptions(o: { initial?: OfficeView | undefined; enabled?: boolean; followWorld?: boolean } = {}) {
  return {
    queryKey: OFFICE_KEY,
    queryFn: fetchOffice,
    enabled: o.enabled ?? true,
    ...(o.initial ? { initialData: o.initial } : {}),
    staleTime: OFFICE_STALE_MS,
    refetchInterval: officeRefetchInterval(!!o.followWorld),
    refetchIntervalInBackground: false,
  } as const;
}
