/**
 * WORLD · T3a — the manifest of the standalone engine (what the server reads), the `Link` header built from it (next.config.mjs, plain JS: it must agree with the TypeScript parser), and the guards of the engine's own build.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ENGINE_DIR, parseEngineManifest } from "@/components/ui/world/engine-manifest";
import { POSTER_SRC } from "@/components/ui/world/poster";

type Rule = { source: string; has?: unknown[]; missing?: unknown[]; headers: { key: string; value: string }[] };
const loadConfig = async () => (await import(/* @vite-ignore */ new URL("../next.config.mjs", import.meta.url).href)) as { officePreloadRules: () => Rule[]; default: { headers: () => Promise<Rule[]> } };

const GOOD = JSON.stringify({ entry: "/world/engine/engine-ABC123.js", preload: ["/world/engine/chunk-DEF456.js"] });

describe("parseEngineManifest", () => {
  it("reads an entry and the files it needs", () => {
    expect(parseEngineManifest(GOOD)).toEqual({ entry: "/world/engine/engine-ABC123.js", preload: ["/world/engine/chunk-DEF456.js"] });
    expect(parseEngineManifest(JSON.stringify({ entry: "/world/engine/e.js" }))).toEqual({ entry: "/world/engine/e.js", preload: [] });
  });
  it("never lists the entry twice", () => {
    expect(parseEngineManifest(JSON.stringify({ entry: "/world/engine/e.js", preload: ["/world/engine/e.js", "/world/engine/c.js"] }))!.preload).toEqual(["/world/engine/c.js"]);
  });
  it("is nothing (no standalone engine) for a missing, broken or odd manifest — an address outside the engine's folder never gets into a page or a header", () => {
    for (const bad of [null, undefined, "", "{", "[]", "{}", JSON.stringify({ entry: 3 }), JSON.stringify({ entry: "/world/engine/../x.js" }), JSON.stringify({ entry: "https://evil.example/e.js" }), JSON.stringify({ entry: "/world/engine/e.mjs" }), JSON.stringify({ entry: "/world/engine/e.js", preload: ["/other/c.js"] }), JSON.stringify({ entry: "/world/engine/e.js", preload: [1] }), JSON.stringify({ entry: '/world/engine/e".js' })]) {
      expect(parseEngineManifest(bad as string | null | undefined), String(bad)).toBeNull();
    }
    expect(ENGINE_DIR).toBe("/world/engine/");
  });
});

describe("the Link header (D208: the poster only — the engine waits for the first paint)", () => {
  it("the office's two rules (dark cookie, any other) carry the picture and nothing of the engine", async () => {
    const { officePreloadRules } = await loadConfig();
    const rules = officePreloadRules();
    expect(rules).toHaveLength(2);
    expect(rules[0]!.headers[0]!.value).toBe(`<${POSTER_SRC.dark}>; rel=preload; as=image; fetchpriority=high`);
    expect(rules[1]!.headers[0]!.value).toBe(`<${POSTER_SRC.light}>; rel=preload; as=image; fetchpriority=high`);
    for (const r of rules) expect(r.headers[0]!.value).not.toContain("modulepreload");
  });
  it("the config's real headers for /office never name an engine file", async () => {
    const { default: cfg } = await loadConfig();
    const office = (await cfg.headers()).filter((r) => r.source === "/office");
    expect(office).toHaveLength(2);
    for (const r of office) expect(JSON.stringify(r.headers)).not.toContain("/world/engine/");
  });
});

describe("the engine's own build (scripts/world-engine-build.mjs)", () => {
  const script = readFileSync(path.join(process.cwd(), "scripts/world-engine-build.mjs"), "utf8");
  it("runs before `next build` (the `prebuild` script) and its output folder is not in git", () => {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
    expect(pkg.scripts.prebuild).toBe("node scripts/world-engine-build.mjs");
    expect(pkg.devDependencies.esbuild).toBeTruthy();
    expect(readFileSync(path.join(process.cwd(), ".gitignore"), "utf8")).toContain("public/world/engine/");
  });
  it("stops the build if React or Next got into the engine, and gives lucide's icons only the small stand-in of React", () => {
    expect(script).toContain("node_modules\\/(react|react-dom|next|scheduler)");
    expect(script).toContain("world-engine-react-shim.mjs");
  });
});
