/**
 * T2c — one-off codemod: `import * as THREE from "three"` → `import { Mesh, Group, … } from "three"` (a namespace import is read by the bundler as «the whole library», named ones let it drop what the map never touches).
 *
 *   node scripts/three-named-imports.mjs [--write]        (dry run without --write: prints what it would do)
 *
 * Deterministic: for every file under src/ it takes the names used as `THREE.Name`, writes them sorted in one import (`import type { … }` when the file only used the namespace as a type), and rewrites each `THREE.Name` to `Name`. A name the file already declares or
 * imports itself is imported under an alias (`Name as ThreeName`) and used by the alias. A file that uses `THREE` any other way (passed around, `THREE[x]`) is left alone and reported; a file whose only use is `void THREE;` loses the import and that line.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const WRITE = process.argv.includes("--write");
const ROOT = path.resolve(import.meta.dirname, "..", "src");
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? walk(path.join(d, f)) : [path.join(d, f)]));
const IMPORT = /^import (type )?\* as THREE from "three";\n/m;

let changed = 0;
for (const file of walk(ROOT).filter((f) => /\.(ts|tsx)$/.test(f)).sort()) {
  let src = readFileSync(file, "utf8");
  const m = IMPORT.exec(src);
  if (!m) continue;
  const typeOnly = !!m[1];
  const body = src.replace(IMPORT, "");
  const used = [...new Set([...body.matchAll(/\bTHREE\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((x) => x[1]))].sort();
  const bare = body.replace(/\bTHREE\.[A-Za-z_][A-Za-z0-9_]*/g, "").replace(/^\s*void THREE;\n/m, "").match(/\bTHREE\b/g);
  if (bare) {
    console.log(`SKIP  ${path.relative(ROOT, file)}: THREE is used as a value (${bare.length}×)`);
    continue;
  }
  const taken = (name) => new RegExp(`(?:\\b(?:const|let|var|function|class|type|interface|enum)\\s+${name}\\b|import\\s[^;]*\\b${name}\\b[^;]*from)`).test(body);
  const alias = new Map(used.map((n) => [n, taken(n) ? `Three${n}` : n]));
  let out = body.replace(/^\s*void THREE;\n/m, "");
  for (const [n, a] of alias) out = out.replace(new RegExp(`\\bTHREE\\.${n}\\b`, "g"), a);
  if (used.length) {
    const spec = used.map((n) => (alias.get(n) === n ? n : `${n} as ${alias.get(n)}`)).join(", ");
    const line = `import ${typeOnly ? "type " : ""}{ ${spec} } from "three";\n`;
    // keep the import where the namespace one was: after the file's header comment and "use client"
    const at = src.indexOf(m[0]);
    out = out.slice(0, at) + line + out.slice(at);
  }
  console.log(`${WRITE ? "WRITE" : "would"} ${path.relative(ROOT, file)}: ${used.length} names${[...alias].some(([n, a]) => n !== a) ? " (aliases: " + [...alias].filter(([n, a]) => n !== a).map(([, a]) => a).join(", ") + ")" : ""}`);
  if (WRITE) writeFileSync(file, out);
  changed++;
}
console.log(`${changed} files`);
