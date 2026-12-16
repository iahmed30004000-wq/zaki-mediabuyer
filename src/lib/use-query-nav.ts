"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Filters that live in the address (so Back, a refresh and a shared link keep them): `set({ key: value | null })` changes those keys and keeps every other one, drops `limit` (a new choice starts from the first page) and
 * replaces the address without scrolling the page away.
 */
export function useQueryNav() {
  const pathname = usePathname();
  const router = useRouter();
  const query = useSearchParams();
  const set = useCallback(
    (updates: Record<string, string | null | undefined>) => {
      // the address as it is NOW (two changes made one after the other must not undo each other)
      const q = new URLSearchParams(typeof window === "undefined" ? query.toString() : window.location.search);
      q.delete("limit");
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === undefined || v === "") q.delete(k);
        else q.set(k, v);
      }
      router.replace(`${pathname}${q.size ? `?${q}` : ""}`, { scroll: false });
    },
    [pathname, router, query],
  );
  return { get: (k: string) => query.get(k), set, query, pathname };
}
