import { redirect } from "next/navigation";
import { shouldRestore, type LastPage } from "@/core/last-filters";
import { currentCaller } from "./auth";
import { loadPagePrefs } from "./ads-page-prefs";

/**
 * D370 · a tab opened bare (no filter in the address, no «مسح الفلاتر») gets the person's last filter on that tab put back, once, by a redirect that keeps the neutral parts (the country). Demo and signed-out callers are never redirected.
 */
export async function restoreLastFilters(page: LastPage, path: string, search: Record<string, unknown>): Promise<void> {
  if (!shouldRestore(search)) return;
  const caller = await currentCaller();
  if (!caller || caller.demo) return;
  const last = (await loadPagePrefs(caller.id)).last[page];
  if (!last) return;
  const keep = new URLSearchParams();
  for (const [k, v] of Object.entries(search)) if (typeof v === "string") keep.set(k, v);
  for (const [k, v] of new URLSearchParams(last)) keep.set(k, v);
  redirect(`${path}?${keep.toString()}`);
}
