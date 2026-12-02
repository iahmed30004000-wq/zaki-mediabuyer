/**
 * WORLD · T3a — the standalone engine's build (scripts/world-engine-build.mjs): made into a temp folder, it gives an entry and the files it needs in SEVERAL parallel files (not one big one), none of them bigger than the cap, with
 * the people's loader left for after the first frame, nothing of React or Next in it, and a manifest the server accepts.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { MAX_FILE_GZ, buildEngine } from "../scripts/world-engine-build.mjs";
import { parseEngineManifest } from "@/components/ui/world/engine-manifest";

const out = mkdtempSync(path.join(tmpdir(), "mb-engine-"));
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe("the engine build", () => {
  it("writes an entry and the files the first frame needs, as several small files", async () => {
    const { manifest, files } = await buildEngine(out);
    // the server takes the manifest as it is
    expect(parseEngineManifest(readFileSync(path.join(out, "manifest.json"), "utf8"))).toEqual(manifest);
    expect(manifest.entry).toMatch(/^\/world\/engine\/engine-[A-Z0-9]+\.js$/);
    expect(manifest.preload.some((p) => /\/renderer-/.test(p))).toBe(true);
    const first = files.filter((f) => f.beforeFirstFrame);
    // the entry, the renderer and what they share: at least four files, none above the cap (the point is parallel streams on a slow line)
    expect(first.length).toBeGreaterThanOrEqual(4);
    for (const f of first) expect(f.gz, f.name).toBeLessThanOrEqual(MAX_FILE_GZ);
    expect(first.map((f) => "/world/engine/" + f.name).sort()).toEqual([manifest.entry, ...manifest.preload].sort());
    // all of it together stays what the first frame has always cost (a monolith was 171 KB gz; the split costs a little more, never twice)
    expect(first.reduce((a, f) => a + f.gz, 0)).toBeLessThan(230 * 1024);
  }, 60_000);

  it("keeps the people's loader (GLTFLoader and the meshopt decoder) for after the first frame, and the entry exports `startWorld`", async () => {
    const { manifest, files } = await buildEngine(out);
    const later = files.filter((f) => !f.beforeFirstFrame);
    expect(later.length).toBeGreaterThanOrEqual(1);
    expect(later.some((f) => /GLTFLoader|KHR_materials|EXT_meshopt/.test(readFileSync(path.join(out, f.name), "utf8")))).toBe(true);
    for (const f of files.filter((x) => x.beforeFirstFrame)) expect(readFileSync(path.join(out, f.name), "utf8"), f.name).not.toMatch(/KHR_materials_pbrSpecularGlossiness/);
    expect(readFileSync(path.join(out, manifest.entry.replace("/world/engine/", "")), "utf8")).toMatch(/startWorld/);
  }, 60_000);
});
