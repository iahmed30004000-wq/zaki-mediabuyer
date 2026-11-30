"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState } from "react";
import { preload } from "react-dom";
import { mark } from "./marks";
import { POSTER_FADE_MS, POSTER_SIZE, POSTER_SRC, nextPosterPhase, posterVariantFromClasses, type PosterPhase, type PosterVariant } from "./poster";

/** The picture the server chose from the theme cookie, handed down to the map (the office page puts it here; the loading stand-in of the 3D chunk reads it). */
export const PosterVariantContext = createContext<PosterVariant | null>(null);

/** The map box of the world: the same box for the picture, the loading stand-in and the 3D world, so nothing moves when one replaces another. On a computer (≥ 900 px) it takes the height of the window under the header. */
export const MAP_BOX_CLASS = "relative -mx-2 h-[min(68vh,560px)] min-[900px]:h-[clamp(420px,calc(100dvh-160px),860px)] touch-none overflow-hidden rounded-3xl bg-surface-2 [&_canvas]:block [&_canvas]:h-full [&_canvas]:w-full";

/** What the page's own `dark` class says (the browser only: the 3D world is never rendered on the server). */
function variantFromPage(): PosterVariant {
  return typeof document === "undefined" ? "light" : posterVariantFromClasses(document.documentElement.className);
}

/** Which picture a map shows: the one it was told, else the one the page handed down, else what the page's class says. */
export function usePosterVariant(told?: PosterVariant | "none"): PosterVariant | null {
  const fromPage = useContext(PosterVariantContext);
  if (told === "none") return null;
  return told ?? fromPage ?? variantFromPage();
}

/**
 * The picture of the empty office, the first child of the map box. `<img>` with its size written (no shift), high priority, the browser's own decoding off the main thread. It is `aria-hidden` once it is fading (the 3D map is the content then).
 * While it is `shown` it is opaque; `fading` makes it transparent over `POSTER_FADE_MS` (opacity only) and `onFaded` is told when that ends.
 */
export function WorldPoster({ variant, phase = "shown", onFaded }: { variant: PosterVariant; phase?: PosterPhase; onFaded?: () => void }) {
  if (phase === "gone") return null;
  // the picture is asked for as early as the page knows (the server writes this link in the head; the browser's scanner finds the <img> itself too)
  preload(POSTER_SRC[variant], { as: "image", fetchPriority: "high" });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a fixed picture of our own, already small; the optimizer would only add a hop
    <img
      src={POSTER_SRC[variant]}
      width={POSTER_SIZE.width}
      height={POSTER_SIZE.height}
      alt="صورة المكتب"
      decoding="async"
      fetchPriority="high"
      draggable={false}
      data-world-poster={phase}
      aria-hidden={phase === "fading" ? true : undefined}
      onTransitionEnd={onFaded}
      className={`pointer-events-none absolute inset-0 z-[1] size-full select-none object-cover transition-opacity ease-out motion-reduce:transition-none ${phase === "fading" ? "opacity-0" : "opacity-100"}`}
      style={{ transitionDuration: `${POSTER_FADE_MS}ms` }}
    />
  );
}

/**
 * The state machine of the picture, fed by the world's mode: it stays while the world is `loading`, fades when it is `3d` (instantly with reduced motion), and goes the moment the map is the flat one. A timer a little longer than the fade removes it
 * even if the browser never reports the end of the transition (a hidden tab).
 */
export function usePosterPhase(mode: "loading" | "3d" | "flat"): { phase: PosterPhase; onFaded: () => void } {
  const [phase, setPhase] = useState<PosterPhase>("shown");
  // derived while rendering (not in an effect): the commit that shows the map is the one that starts the fade, with no turn between them
  const [seen, setSeen] = useState(mode);
  if (seen !== mode) {
    setSeen(mode);
    if (mode !== "loading") {
      const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const next = nextPosterPhase(phase, mode === "3d" ? "frame" : "flat", reduced);
      if (next !== phase) setPhase(next);
    }
  }
  // a note on the timeline at the commit itself (a layout effect), so the measurement says when the fade really began
  useLayoutEffect(() => {
    if (phase === "fading") mark("world:poster-fading");
    if (phase === "gone") mark("world:poster-gone");
  }, [phase]);
  useEffect(() => {
    if (phase !== "fading") return;
    const t = setTimeout(() => setPhase((p) => nextPosterPhase(p, "faded", false)), POSTER_FADE_MS + 120);
    return () => clearTimeout(t);
  }, [phase]);
  return { phase, onFaded: () => setPhase((p) => nextPosterPhase(p, "faded", false)) };
}

/**
 * What stands in the place of the map while the 3D chunk is still coming (and what the server writes into the first HTML): the same box with the picture in it and a small hint. The picture is chosen by the page (`PosterVariantContext`, from the theme cookie) — light when nobody said.
 */
export function WorldMapLoading() {
  const told = useContext(PosterVariantContext);
  return (
    <div className="space-y-2">
      <div className={MAP_BOX_CLASS} data-world-loading="">
        <WorldPoster variant={told ?? "light"} />
        <WorldHint />
      </div>
    </div>
  );
}

/** «عم نجهّز المكتب…» as a small note at the edge of the picture: it blocks nothing, the picture is what the eye sees. */
export function WorldHint() {
  return <p className="pointer-events-none absolute inset-x-0 bottom-2.5 z-[2] !mx-auto w-max rounded-full bg-scrim/70 !px-3 !py-0.5 text-sm font-bold text-white">عم نجهّز المكتب…</p>;
}
