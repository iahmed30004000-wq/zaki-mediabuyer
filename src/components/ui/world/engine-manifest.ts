/**
 * WORLD · T3a — THE MANIFEST OF THE STANDALONE ENGINE (the pure half: no fs, no React; tested). `scripts/world-engine-build.mjs` bundles the 3D engine into content-hashed files under `public/world/engine/` and writes
 * `manifest.json` beside them: `{ "entry": "/world/engine/engine-<hash>.js", "preload": ["/world/engine/chunk-<hash>.js"] }` (the files the entry needs before it can run). The page reads it on the server (`src/server/world-engine.ts`) to
 * write the engine's address into the first HTML and the answer's `Link` header; no environment variable, nothing to configure. A missing or odd manifest is «no standalone engine»: the page builds the world the way it did before T3a.
 */
import type { EngineRef } from "./island";

/** Where the build writes the files (under `public/`). Everything the manifest names must be under it: nothing else is ever put in a header or a script. */
export const ENGINE_DIR = "/world/engine/";

const ADDRESS = /^\/world\/engine\/[A-Za-z0-9._-]+\.js$/;

/** The engine's files from the text of `manifest.json`, or null when it is not a manifest this code can trust (wrong shape, an address outside the engine's folder). */
export function parseEngineManifest(text: string | null | undefined): EngineRef | null {
  if (!text) return null;
  try {
    const m = JSON.parse(text) as { entry?: unknown; preload?: unknown };
    if (typeof m.entry !== "string" || !ADDRESS.test(m.entry)) return null;
    const preload = Array.isArray(m.preload) ? m.preload : [];
    if (!preload.every((p): p is string => typeof p === "string" && ADDRESS.test(p))) return null;
    return { entry: m.entry, preload: preload.filter((p) => p !== m.entry) };
  } catch {
    return null;
  }
}

/** The value of the `Link` header entries for the engine (`rel=modulepreload`, high priority), joined with the commas a header uses between links. Empty for no engine. */
export function engineLinkValue(engine: EngineRef | null): string {
  if (!engine) return "";
  return [engine.entry, ...engine.preload].map((href) => `<${href}>; rel=modulepreload; fetchpriority=high`).join(", ");
}
