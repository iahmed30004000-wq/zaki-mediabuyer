"use client";

/**
 * WORLD · T2c — «tell the browser about the 3D engine in the page's HEAD». The map's two scripts (the shell and the three.js engine, ≈ 280 KB) used to be asked for only when the office's module ran, after the page had loaded and was hydrating
 * (`warm.ts`): the line was idle for 0.6 s before the request even started. A `next/dynamic` import that is rendered on the server (not `ssr: false`) makes Next write the chunks it needs into the document as preload links, so the browser asks for them with
 * the first bytes of the page. This component draws nothing; it exists to be that import. The side-effect imports are on purpose (the engine is what the map loads later: the same chunks, so they are in the cache by then). T3a: used only when the standalone engine file is not there; with it `engine-preload.tsx` hints that file instead.
 */
import "./engine";

export default function EngineHint(): null {
  return null;
}
