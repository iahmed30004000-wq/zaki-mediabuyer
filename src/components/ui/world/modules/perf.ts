/**
 * LANE W6-perf-fallback — the world costs nothing while nobody sees it, and never drags a weak phone down.
 *  · drawing is paused (`ctx.setPaused`) while the tab is hidden (visibilitychange) or the canvas is off-screen (IntersectionObserver on the host element); the host restarts its clock on resume, so there is no big first step;
 *  · the pixel ratio is capped at 2 and follows the host's size (ResizeObserver);
 *  · adaptive quality: if the frames of the last ~2 s average slower than 28 ms (under ~36 fps) the pixel ratio goes down one step at a time (never under 1) and the shadows go off — it never goes back up, so it cannot flap.
 * `prefers-reduced-motion` is `ctx.opts.reducedMotion`, which the modules that move things already read; nothing new is exposed here.
 * The decisions are pure (`shouldPause`, `capRatio`, `nextQuality`, tested in tests/world-perf.test.ts); the module only wires them to the browser. Owned paths: this file, `../fallback.tsx`, `../credits.tsx`, `../flat/**`.
 */
import type { WorldContext, WorldModule } from "../types";

/** The pixel ratio never goes above this (a phone's 3× screen draws nine times the pixels for nothing the eye sees). */
export const MAX_PIXEL_RATIO = 2;
/** …nor under this: below 1 the picture turns to mush. */
export const MIN_PIXEL_RATIO = 1;
/** One step down when the frames are slow. */
export const RATIO_STEP = 0.5;
/** How long the frames are measured before one decision (ms of drawing time, not wall time: a paused world does not count). */
export const QUALITY_WINDOW_MS = 2000;
/** An average frame slower than this (≈36 fps) is slow. */
export const SLOW_FRAME_MS = 28;
/** A single frame longer than this is a stall (a tab switch, a garbage collection), counted as this long, not more. */
export const STALL_MS = 100;

/** Draw only when the tab is open AND the canvas is on the screen. */
export const shouldPause = (tabHidden: boolean, onScreen: boolean): boolean => tabHidden || !onScreen;

/** The device's pixel ratio, kept between 1 and 2 (an odd value, 0 or NaN, counts as 1). */
export function capRatio(dpr: number): number {
  const v = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.min(MAX_PIXEL_RATIO, Math.max(MIN_PIXEL_RATIO, v));
}

export interface Quality {
  /** the pixel ratio in use */
  ratio: number;
  /** adaptive quality never lets the ratio go above this again */
  ceiling: number;
  shadows: boolean;
  /** the measuring window so far */
  sumMs: number;
  frames: number;
}

export const initialQuality = (dpr: number): Quality => ({ ratio: capRatio(dpr), ceiling: capRatio(dpr), shadows: true, sumMs: 0, frames: 0 });

/** The pixel ratio for a device ratio (it may change: browser zoom, a window moved to another screen) under what adaptive quality has already taken away. */
export const ratioFor = (q: Quality, dpr: number): number => Math.min(capRatio(dpr), q.ceiling);

/**
 * One frame of measuring. Adds the frame to the window; when the window is full (≥ 2 s) decides once: slow average → the ratio one step down (not under 1) and the shadows off, then the window starts again. Pure: returns a new state.
 */
export function nextQuality(q: Quality, frameMs: number): Quality {
  if (!Number.isFinite(frameMs) || frameMs <= 0) return q;
  const sumMs = q.sumMs + Math.min(frameMs, STALL_MS);
  const frames = q.frames + 1;
  if (sumMs < QUALITY_WINDOW_MS) return { ...q, sumMs, frames };
  const slow = sumMs / frames > SLOW_FRAME_MS;
  if (!slow) return { ...q, sumMs: 0, frames: 0 };
  const ratio = Math.max(MIN_PIXEL_RATIO, q.ratio - RATIO_STEP);
  return { ratio, ceiling: Math.min(q.ceiling, ratio), shadows: false, sumMs: 0, frames: 0 };
}

interface Live {
  q: Quality;
  off: () => void;
}
const lives = new WeakMap<WorldContext, Live>();

/** Shadows off for real: the renderer, every light, and the materials (three.js recompiles them without the shadow code). */
function shadowsOff(ctx: WorldContext): void {
  ctx.renderer.shadowMap.enabled = false;
  ctx.scene.traverse((o) => {
    const l = o as { isLight?: boolean; castShadow?: boolean; material?: unknown };
    if (l.isLight) l.castShadow = false;
    const m = l.material as { needsUpdate?: boolean } | { needsUpdate?: boolean }[] | undefined;
    (Array.isArray(m) ? m : m ? [m] : []).forEach((x) => {
      x.needsUpdate = true;
    });
  });
}

export const perfModule: WorldModule = {
  id: "perf",
  // it only sets the renderer's size and pixel ratio and watches the tab: nothing of the scene, so it starts when the renderer is here
  attach(ctx) {
    const { renderer, opts } = ctx;
    const host = opts.host;
    const live: Live = { q: initialQuality(window.devicePixelRatio), off: () => {} };
    lives.set(ctx, live);
    renderer.setPixelRatio(live.q.ratio);

    // --- pause: tab hidden / canvas off-screen
    let tabHidden = document.visibilityState === "hidden";
    let onScreen = true;
    let paused = false;
    const apply = (): void => {
      const want = shouldPause(tabHidden, onScreen);
      if (want === paused) return;
      paused = want;
      ctx.setPaused(want);
    };
    const onVis = (): void => {
      tabHidden = document.visibilityState === "hidden";
      apply();
    };
    document.addEventListener("visibilitychange", onVis);
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        onScreen = last.isIntersecting;
        apply();
      });
      io.observe(host);
    }

    // --- size and pixel ratio follow the host
    let ro: ResizeObserver | null = null;
    const fit = (): void => {
      const r = ratioFor(live.q, window.devicePixelRatio);
      if (r !== live.q.ratio) live.q = { ...live.q, ratio: r };
      renderer.setPixelRatio(r);
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      ctx.camera.aspect = w / h;
      ctx.camera.updateProjectionMatrix();
    };
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(fit);
      ro.observe(host);
    }

    live.off = () => {
      document.removeEventListener("visibilitychange", onVis);
      io?.disconnect();
      ro?.disconnect();
    };
  },
  update(ctx, dt) {
    const live = lives.get(ctx);
    // dt is 0 on the first frame after a resume (the host restarts its clock): nothing is measured then
    if (!live || dt <= 0) return;
    const before = live.q;
    live.q = nextQuality(before, dt * 1000);
    if (live.q.ratio !== before.ratio) {
      ctx.renderer.setPixelRatio(live.q.ratio);
    }
    if (before.shadows && !live.q.shadows) shadowsOff(ctx);
  },
  dispose(ctx) {
    lives.get(ctx)?.off();
    lives.delete(ctx);
  },
};
