/**
 * WORLD · S3 — THE POSTER OF THE OFFICE (the pure half; no React, no DOM: tested without a browser). The office page shows a LIGHT PICTURE of the empty office at once (it is in the first HTML), keeps it until the 3D world has drawn its first
 * frame, then fades it out (opacity only) and removes it. Two pictures, light and dark, drawn from the real 3D scene by `scripts/world-poster.ts` (no characters, no names, no text of anybody's data), kept for a year by the browser (`/world/*`).
 *  · `posterVariantFor`  — which picture: the theme's cookie (`mb_theme`) on the server, the site's own `dark` class in the browser; light unless the theme says dark.
 *  · `nextPosterPhase`   — the three states of the picture: shown → fading → gone (reduced motion: shown → gone at once).
 */
import { THEME_KEYS, isDarkTheme, themeOf } from "@/lib/themes/registry";

export type PosterVariant = "light" | "dark";

/** The size of the file (not of the screen): the map box is about 380 × 560 on a phone and the picture is drawn at twice that (a phone screen is 2 ×), shown to cover the box like the 3D camera does (the same height of world, whatever the width). */
export const POSTER_SIZE = { width: 760, height: 1120 } as const;

export const POSTER_SRC: Readonly<Record<PosterVariant, string>> = { light: "/world/poster-light.webp", dark: "/world/poster-dark.webp" };

/** How long the cross-fade lasts (ms). */
export const POSTER_FADE_MS = 220;

/** The picture for the value of the theme cookie (`mb_theme`); an absent or unknown value is the default theme: light. */
export function posterVariantFor(themeCookie: string | null | undefined): PosterVariant {
  return isDarkTheme(themeOf(themeCookie)) ? "dark" : "light";
}

/** The picture for the classes of the page's root element (the root layout writes `dark` for a dark theme, from the same cookie). */
export function posterVariantFromClasses(rootClassName: string | null | undefined): PosterVariant {
  return (rootClassName ?? "").split(/\s+/).includes("dark") ? "dark" : "light";
}

/** Every theme key has a picture (a test holds it: a new dark theme must not fall to the light one by accident). */
export const POSTER_THEMES: readonly string[] = THEME_KEYS;

export type PosterPhase = "shown" | "fading" | "gone";
/** frame: the 3D world drew its first frame · flat: there is no WebGL (the flat map is used, no picture) · faded: the fade ended (or its time is up) */
export type PosterEvent = "frame" | "flat" | "faded";

/** The three states of the picture. It only goes forward: a late event of an earlier state changes nothing (a frame after it is gone does not bring it back). */
export function nextPosterPhase(phase: PosterPhase, event: PosterEvent, reducedMotion: boolean): PosterPhase {
  if (phase === "gone") return "gone";
  if (event === "flat") return "gone";
  if (event === "frame") return phase === "shown" ? (reducedMotion ? "gone" : "fading") : phase;
  return phase === "fading" ? "gone" : phase;
}

/** The picture's classes in each state (opacity only), and the hint's: written once, used by the React poster (`world-poster.tsx`) and by the island's plain HTML (`island.ts`), so the two look the same. */
export const POSTER_IMG_BASE_CLASS = "pointer-events-none absolute inset-0 z-[1] size-full select-none object-cover transition-opacity ease-out motion-reduce:transition-none";
export const POSTER_SHOWN_CLASS = "opacity-100";
export const POSTER_FADING_CLASS = "opacity-0";
export const WORLD_HINT_CLASS = "pointer-events-none absolute inset-x-0 bottom-2.5 z-[2] !mx-auto w-max rounded-full bg-scrim/70 !px-3 !py-0.5 text-sm font-bold text-white";
export const WORLD_HINT_TEXT = "عم نجهّز المكتب…";
export const POSTER_ALT = "صورة المكتب";
