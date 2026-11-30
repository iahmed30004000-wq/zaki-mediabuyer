#!/usr/bin/env node
/**
 * Writes src/lego/sprite.tsx from the mockup's inline icon sprite (docs/lego/world-pack/mockup/index.html).
 *
 *   npx tsx scripts/build-lego-sprite.mjs           write the file
 *   npx tsx scripts/build-lego-sprite.mjs --check   write nothing; exit 1 if the file is stale
 *
 * tests/lego-sprite.test.ts fails while the committed file differs from what this script would write.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEGO_SPRITE_FILE, LEGO_SPRITE_SOURCE, extractSprite, renderSpriteModule } from "./lego-sprite.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, LEGO_SPRITE_FILE);
const out = renderSpriteModule(extractSprite(readFileSync(path.join(root, LEGO_SPRITE_SOURCE), "utf8")));

let current = null;
try {
  current = readFileSync(target, "utf8");
} catch {
  current = null;
}

if (process.argv.includes("--check")) {
  if (current === out) console.log(`${LEGO_SPRITE_FILE} is up to date`);
  else {
    console.error(`${LEGO_SPRITE_FILE} is stale — run: npx tsx scripts/build-lego-sprite.mjs`);
    process.exit(1);
  }
} else if (current === out) {
  console.log(`${LEGO_SPRITE_FILE} unchanged`);
} else {
  writeFileSync(target, out);
  console.log(`wrote ${LEGO_SPRITE_FILE} (${out.length} bytes)`);
}
