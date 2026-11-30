/**
 * THE OFFICE'S REFRESH RULE (LEGO S2a). The office screen (counters, desk cards, the 3D map) must show a run that starts from calm as fast as the world does: the same 5 s as `WORLD_POLL_MS`, whoever is working or not,
 * and nothing at all while the tab is hidden. Pure, so the rule is tested without a browser.
 *
 * Two ways to keep the office fresh, never both at once:
 *  - the office page asks `GET /api/world` (which carries the office it drew the snapshot from) and the answer is also written into the office's own cache (`followWorld`): ONE request every 5 s feeds the counters, the desk cards and the 3D map;
 *  - any other screen that only reads the office (the home strip) asks `GET /api/office` by itself, also every 5 s while it is seen.
 */
import { WORLD_POLL_MS } from "./world";

/** The key of the office in the page's cache (the world's answer is written under it too). */
export const OFFICE_KEY = ["office"] as const;

/** How often the office is asked for while the tab is seen: exactly as often as the world. */
export const OFFICE_POLL_MS = WORLD_POLL_MS;
/** A little less than the poll, so a poll tick always finds the answer stale (no request is skipped) while a remount a second later does not ask twice. */
export const OFFICE_STALE_MS = OFFICE_POLL_MS - 500;

/** The `refetchInterval` of the office query: 5 s, unless the world's answer feeds it (then it never asks by itself). */
export function officeRefetchInterval(followWorld: boolean): number | false {
  return followWorld ? false : OFFICE_POLL_MS;
}
