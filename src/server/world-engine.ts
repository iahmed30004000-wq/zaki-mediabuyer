import { readFileSync } from "node:fs";
import path from "node:path";
import { parseEngineManifest } from "@/components/ui/world/engine-manifest";
import type { EngineRef } from "@/components/ui/world/island";

let cached: { at: number; value: EngineRef | null } | null = null;

/**
 * The standalone 3D engine's files (T3a), read from `public/world/engine/manifest.json` that the build writes (`scripts/world-engine-build.mjs`). Null when there is none (a build that skipped the step) and always in development: the office then builds
 * its world after the page is alive, as before. A null answer is looked at again after a minute, a found one is kept (the files are named by their content: they never change under the same name).
 */
export function readEngineManifest(root: string = process.cwd()): EngineRef | null {
  // a development server runs the source: an engine file left over from an earlier build would be a stale copy of it
  if (process.env.NODE_ENV !== "production") return null;
  if (cached && (cached.value || Date.now() - cached.at < 60_000)) return cached.value;
  let value: EngineRef | null = null;
  try {
    value = parseEngineManifest(readFileSync(path.join(root, "public", "world", "engine", "manifest.json"), "utf8"));
  } catch {
    value = null;
  }
  cached = { at: Date.now(), value };
  return value;
}
