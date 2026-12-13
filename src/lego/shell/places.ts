import type { PlaceKey } from "@/lib/nav";

/**
 * The shell's icons, by the mockup's names (src/lego/sprite.tsx). The home keeps the mockup's `armchair`, the tasks its `stack` and the rules its `shield-check` (now under «المزيد»); the numbers are its `chart-bar`.
 * A place the mockup does not know gets `armchair`.
 */
export const PLACE_ICON: Record<PlaceKey | "inbox" | "settings", string> = {
  office: "armchair",
  results: "check-circle",
  ads: "megaphone",
  numbers: "chart-bar",
  tasks: "stack",
  rules: "shield-check",
  inbox: "tray-arrow-down",
  settings: "faders",
};

export const iconOfPlace = (key: string): string => (PLACE_ICON as Record<string, string>)[key] ?? "armchair";

/** The places whose screen is a mockup screen with its own big title (`.hd h1`): the header there shows the time under the name instead of the question. */
export const CLOCK_ROOTS: readonly string[] = ["/office", "/tasks", "/rules"];
