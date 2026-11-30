#!/usr/bin/env node
/**
 * Writes src/lego/lego.css from the mockup's stylesheet (docs/lego/world-pack/mockup/src/style.css), scoped under `.lego` (scripts/lego-css.ts).
 *
 *   npx tsx scripts/build-lego-css.mjs           write the file
 *   npx tsx scripts/build-lego-css.mjs --check   write nothing; exit 1 if the file is stale
 *
 * tests/lego-css.test.ts fails (in `npm test` and CI) while the committed file differs from what this script would write.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEGO_CSS_FILE, LEGO_CSS_SOURCE, buildLegoCss } from "./lego-css.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, LEGO_CSS_FILE);
const css = buildLegoCss(readFileSync(path.join(root, LEGO_CSS_SOURCE), "utf8"));

let current = null;
try {
  current = readFileSync(target, "utf8");
} catch {
  current = null;
}

if (process.argv.includes("--check")) {
  if (current === css) {
    console.log(`${LEGO_CSS_FILE} is up to date`);
  } else {
    console.error(`${LEGO_CSS_FILE} is stale — run: npx tsx scripts/build-lego-css.mjs`);
    process.exit(1);
  }
} else if (current === css) {
  console.log(`${LEGO_CSS_FILE} unchanged`);
} else {
  writeFileSync(target, css);
  console.log(`wrote ${LEGO_CSS_FILE} (${css.length} bytes)`);
}
