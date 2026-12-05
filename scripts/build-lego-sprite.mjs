#!/usr/bin/env node
/**
 * Writes the icon sprite's three files from the mockup's inline sprite (docs/lego/world-pack/mockup/index.html):
 *   src/lego/sprite.tsx        the string, the names and <Sprite/> (server side)
 *   src/lego/sprite-url.ts     the file's address with its fingerprint (what the icons import)
 *   public/icons/lego-sprite.svg   the file itself (D206)
 *
 *   npx tsx scripts/build-lego-sprite.mjs           write the files
 *   npx tsx scripts/build-lego-sprite.mjs --check   write nothing; exit 1 if one of them is stale
 *
 * tests/lego-sprite.test.ts fails while a committed file differs from what this script would write.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEGO_SPRITE_FILE, LEGO_SPRITE_PUBLIC, LEGO_SPRITE_SOURCE, LEGO_SPRITE_URL_FILE, extractSprite, renderSpriteFile, renderSpriteModule, renderSpriteUrlModule } from "./lego-sprite.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const svg = extractSprite(readFileSync(path.join(root, LEGO_SPRITE_SOURCE), "utf8"));
const files = [
  [LEGO_SPRITE_FILE, renderSpriteModule(svg)],
  [LEGO_SPRITE_URL_FILE, renderSpriteUrlModule(svg)],
  [LEGO_SPRITE_PUBLIC, renderSpriteFile(svg)],
];

let stale = 0;
for (const [file, out] of files) {
  const target = path.join(root, file);
  let current = null;
  try {
    current = readFileSync(target, "utf8");
  } catch {
    current = null;
  }
  if (process.argv.includes("--check")) {
    if (current === out) console.log(`${file} is up to date`);
    else {
      console.error(`${file} is stale — run: npx tsx scripts/build-lego-sprite.mjs`);
      stale++;
    }
  } else if (current === out) {
    console.log(`${file} unchanged`);
  } else {
    writeFileSync(target, out);
    console.log(`wrote ${file} (${out.length} bytes)`);
  }
}
if (stale) process.exit(1);
