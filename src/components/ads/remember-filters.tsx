"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { lastQueryOf, type LastPage } from "@/core/last-filters";
import { callJson } from "@/lib/call";

/**
 * Keeps this person's last filter of a tab (D370): when the address's filters change it saves them (a moment after the last press), so the tab opens on them next time, on any device.
 * It draws nothing; it never saves on the first draw (an address someone shared is not the person's own choice until they change something); a failed save is silent (the filter itself works from the address).
 */
export function RememberFilters({ page }: { page: LastPage }) {
  const query = useSearchParams();
  const now = lastQueryOf(page, query);
  const sent = useRef(now);
  useEffect(() => {
    if (now === sent.current) return;
    const t = setTimeout(() => {
      sent.current = now;
      void callJson("/api/ads/page-prefs", { method: "PUT", body: { last: { [page]: now } } });
    }, 700);
    return () => clearTimeout(t);
  }, [now, page]);
  return null;
}
