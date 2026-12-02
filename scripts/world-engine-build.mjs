#!/usr/bin/env node
/**
 * WORLD · T3a — builds the 3D engine as a STANDALONE ES module, so the office can start its map from the first HTML, before React and the page's own scripts have arrived (docs/lego/parity/T3/NOTES.md).
 *
 *   node scripts/world-engine-build.mjs        (`npm run build` runs it first: the `prebuild` script)
 *
 * Entries: src/components/ui/world/engine.ts (`startWorld`: the host, the modules, the people's loader) and src/components/ui/world/webgl-renderer.ts (three.js's renderer, which `startWorld` asks for with `import()`); everything is bundled
 * from three.js's per-file sources, nothing of React or Next. Output, under public/world/engine/ (served as `/world/engine/…`, kept by the browser for a year: next.config.mjs):
 *   · engine-<hash>.js, renderer-<hash>.js and the chunk-<hash>.js files they share — what the first frame needs, in FOUR parallel files of 30–80 KB gz instead of one of 150 (on a slow line every file is one stream of several that share it, so the engine gets more of the
 *     line when it is more files; the manifest lists them all, the page's head and the answer's `Link` header ask for all of them with the first bytes)
 *   · one more chunk, the loader of the people's models, which the world asks for only AFTER its first frame
 *   · manifest.json     { entry, preload } — the entry and the files it needs before it can run (src/server/world-engine.ts reads it)
 * The names are made from the content, so a changed engine is a new address and a cached one never goes stale. The folder is not in git (.gitignore): every build makes it. A build that cannot make it fails.
 * Guards (the build stops): React or Next inside the bundle (the engine must not carry the page's runtime a second time: `react` is the small stand-in of scripts/world-engine-react-shim.mjs); one file before the first frame bigger than `MAX_FILE_GZ`.
 */
import { build } from "esbuild";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL_BASE = "/world/engine/";
const ENTRY = "src/components/ui/world/engine.ts";
/** The renderer (three.js's biggest part) is a second entry the engine asks for with `import()` before it builds: its own file(s), fetched in parallel with the engine's. */
const RENDERER = "src/components/ui/world/webgl-renderer.ts";
/** No file the first frame waits for may be bigger than this (KB, gzip level 9): the point of the split is parallel streams. */
export const MAX_FILE_GZ = 90 * 1024;

const SRC = path.join(root, "node_modules", "three", "src");

/**
 * three.js from its per-file sources. The package's own entry (`src/Three.js`) is a barrel with `export *` and a few statements of its own; behind it the bundler cannot tell which parts only the renderer needs, and the whole of three.js lands in one shared
 * file. So the engine gets a barrel written here from the package's own list of exports (the same names, the same files; no side effects: the two checks of `window.__THREE__` are not needed), WITHOUT the renderer and its shader library (only the renderer reads those), and `webgl-renderer.ts` gets the renderer alone: the shaders then travel in the renderer's file, and the engine's own files hold only what building the scene needs.
 */
function threeBarrel() {
  const text = readFileSync(path.join(SRC, "Three.js"), "utf8");
  const abs = (rel) => JSON.stringify(path.resolve(SRC, rel));
  const lines = [];
  for (const m of text.matchAll(/^export\s*\{([^}]*)\}\s*from\s*'([^']+)';/gm)) if (!/renderers\/(WebGLRenderer|shaders\/(ShaderChunk|ShaderLib|UniformsLib))\.js$/.test(m[2])) lines.push(`export {${m[1]}} from ${abs(m[2])};`);
  for (const m of text.matchAll(/^export\s*\*\s*from\s*'([^']+)';/gm)) if (!/Three\.Legacy\.js$/.test(m[1])) lines.push(`export * from ${abs(m[1])};`);
  if (lines.length < 100) throw new Error("world engine: three/src/Three.js has an unexpected shape (the barrel could not be written)");
  return lines.join("\n");
}

const threeFromSource = {
  name: "three-from-source",
  setup(b) {
    const barrel = threeBarrel();
    const renderer = `export { WebGLRenderer } from ${JSON.stringify(path.join(SRC, "renderers", "WebGLRenderer.js"))};`;
    b.onResolve({ filter: /^three$/ }, (a) => (/webgl-renderer\.ts$/.test(a.importer) ? { path: "renderer", namespace: "three-src" } : { path: "barrel", namespace: "three-src" }));
    b.onLoad({ filter: /^barrel$/, namespace: "three-src" }, () => ({ contents: barrel, loader: "js", resolveDir: SRC }));
    b.onLoad({ filter: /^renderer$/, namespace: "three-src" }, () => ({ contents: renderer, loader: "js", resolveDir: SRC }));
  },
};

/** Bundles the engine into `outDir` (emptied first) and writes `manifest.json` there. Returns the manifest and what each file weighs. */
export async function buildEngine(outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const result = await build({
    absWorkingDir: root,
    entryPoints: { engine: ENTRY, renderer: RENDERER },
    outdir: outDir,
    entryNames: "[name]-[hash]",
    chunkNames: "chunk-[hash]",
    bundle: true,
    splitting: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    legalComments: "none",
    metafile: true,
    tsconfig: "tsconfig.json",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    // the icons' lucide components only need createElement and forwardRef: a 20-line stand-in, not React (scripts/world-engine-react-shim.mjs)
    alias: { react: path.join(root, "scripts", "world-engine-react-shim.mjs") },
    plugins: [threeFromSource],
    logLevel: "warning",
  });

  const outputs = result.metafile.outputs;
  const rel = (file) => file.split(path.sep).join("/").replace(/^.*\/(?=[^/]+$)/, "");
  const keyOf = (entry) => Object.keys(outputs).find((k) => outputs[k].entryPoint === entry);
  const entryKey = keyOf(ENTRY);
  const rendererKey = keyOf(RENDERER);
  if (!entryKey || !rendererKey) throw new Error("world engine: an entry was not written");

  // what the first frame needs before it can run: the two entries and their static imports, all the way down (a dynamic import elsewhere is asked for later, after the first frame)
  // in the order they are asked for: the entry, then the renderer (the long pole: the biggest of the files, and the first frame waits for its arrival), then what the scene is built from. Measured: asking for the renderer last, or in
  // pieces, or at a low priority, all made the first frame later or the first paint later.
  const needed = new Set([entryKey, rendererKey]);
  const walk = (key) => {
    for (const imp of outputs[key]?.imports ?? []) {
      if (imp.kind !== "import-statement") continue;
      const k = Object.keys(outputs).find((o) => rel(o) === rel(imp.path));
      if (!k || needed.has(k)) continue;
      needed.add(k);
      walk(k);
    }
  };
  walk(entryKey);
  walk(rendererKey);

  // guard: nothing of the page's own runtime in the engine
  const bad = new Set();
  for (const out of Object.values(outputs)) for (const input of Object.keys(out.inputs)) if (/node_modules\/(react|react-dom|next|scheduler)\//.test(input)) bad.add(input.split("node_modules/")[1]?.split("/")[0]);
  if (bad.size) throw new Error(`world engine: the bundle pulled in ${[...bad].join(", ")} — the engine must stay free of React and Next (scripts/world-engine-build.mjs)`);

  const files = Object.keys(outputs).map((key) => {
    const gz = gzipSync(readFileSync(path.join(root, key.startsWith(outDir) ? path.relative(root, key) : key)), { level: 9 }).length;
    return { name: rel(key), bytes: outputs[key].bytes, gz, beforeFirstFrame: needed.has(key) };
  });
  const tooBig = files.filter((f) => f.beforeFirstFrame && f.gz > MAX_FILE_GZ);
  if (tooBig.length) throw new Error(`world engine: ${tooBig.map((f) => `${f.name} (${(f.gz / 1024).toFixed(0)} KB gz)`).join(", ")} is bigger than ${MAX_FILE_GZ / 1024} KB gz — the first frame's files must stay several and small (scripts/world-engine-build.mjs)`);

  const manifest = { entry: URL_BASE + rel(entryKey), preload: [...needed].filter((k) => k !== entryKey).map((k) => URL_BASE + rel(k)) };
  writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return { manifest, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files } = await buildEngine(path.join(root, "public", "world", "engine"));
  const kb = (n) => (n / 1024).toFixed(1);
  let before = 0;
  for (const f of files) {
    if (f.beforeFirstFrame) before += f.gz;
    console.log(`world engine: ${f.name}  ${kb(f.bytes)} KB  (${kb(f.gz)} KB gz)${f.beforeFirstFrame ? "  [before the first frame]" : "  [after it]"}`);
  }
  console.log(`world engine: ${kb(before)} KB gz before the first frame, in ${files.filter((f) => f.beforeFirstFrame).length} files`);
}
