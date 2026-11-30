import type { PlaceKey } from "@/lib/nav";

/**
 * The shell's icons, by the mockup's names (src/lego/sprite.tsx). The first three are the mockup's own bar (`navH`: armchair · stack · shield-check); the dashboard is the mockup's `chart-bar`.
 * A place the mockup does not know gets `armchair`.
 */
export const PLACE_ICON: Record<PlaceKey | "inbox" | "settings", string> = {
  office: "armchair",
  tasks: "stack",
  rules: "shield-check",
  dashboard: "chart-bar",
  inbox: "tray-arrow-down",
  settings: "faders",
};

export const iconOfPlace = (key: string): string => (PLACE_ICON as Record<string, string>)[key] ?? "armchair";

/** The places whose screen is a mockup screen with its own big title (`.hd h1`): the header there shows the time under the name instead of the question. */
export const CLOCK_ROOTS: readonly string[] = ["/office", "/tasks", "/rules"];
