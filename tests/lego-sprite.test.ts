import { readFileSync, readdirSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { LEGO_SPRITE_FILE, LEGO_SPRITE_PUBLIC, LEGO_SPRITE_SOURCE, LEGO_SPRITE_URL_FILE, extractSprite, renderSpriteFile, renderSpriteModule, renderSpriteUrlModule, spriteNames } from "../scripts/lego-sprite";
import { SPRITE_URL } from "@/lego/sprite-url";
import { ICON_NAMES, SPRITE_SVG, Sprite } from "@/lego/sprite";
import { Icon } from "@/lego/icon";

const MOCKUP = "docs/lego/world-pack/mockup";
const html = readFileSync(`${MOCKUP}/index.html`, "utf8");
const sources = readdirSync(`${MOCKUP}/src`).filter((f) => f.endsWith(".js")).map((f) => readFileSync(`${MOCKUP}/src/${f}`, "utf8"));
// the page without its sprite: the markup of index.html outside the <svg> block
const sprite = extractSprite(html);
const page = html.replace(sprite, "");

describe("the icon sprite", () => {
  it("src/lego/sprite.tsx is exactly what scripts/build-lego-sprite.mjs writes from the mockup (byte-faithful)", () => {
    expect(readFileSync(LEGO_SPRITE_FILE, "utf8")).toBe(renderSpriteModule(sprite));
    expect(LEGO_SPRITE_SOURCE).toContain("mockup/index.html");
    expect(SPRITE_SVG).toBe(sprite);
  });
  it("has the 124 Phosphor symbols of the mockup, once each", () => {
    expect(ICON_NAMES).toHaveLength(spriteNames(sprite).length);
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
    expect(ICON_NAMES.length).toBeGreaterThan(100);
  });
  it("D206: the sprite is a file (public/icons/lego-sprite.svg) and its address carries the file's fingerprint — all three generated files are current", () => {
    expect(readFileSync(LEGO_SPRITE_PUBLIC, "utf8")).toBe(renderSpriteFile(sprite));
    expect(readFileSync(LEGO_SPRITE_URL_FILE, "utf8")).toBe(renderSpriteUrlModule(sprite));
    expect(SPRITE_URL).toMatch(/^\/icons\/lego-sprite\.svg\?v=[0-9a-f]{8}$/);
    expect(readFileSync(LEGO_SPRITE_PUBLIC, "utf8")).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect((readFileSync(LEGO_SPRITE_PUBLIC, "utf8").match(/<symbol /g) ?? []).length).toBe(ICON_NAMES.length);
  });
  it("<Sprite/> writes nothing into the page (the 49 KB used to be in every answer twice)", () => {
    const out = renderToStaticMarkup(h(Sprite));
    expect(out).not.toContain("<symbol");
    expect(out).toContain(SPRITE_URL);
  });
  it("<Icon n/> is the mockup's I(n), pointing at the sprite file", () => {
    expect(renderToStaticMarkup(h(Icon, { n: "receipt" }))).toBe(`<svg class="i" aria-hidden="true"><use href="${SPRITE_URL}#i-receipt"></use></svg>`);
  });
  it("every icon name the mockup uses exists in the sprite", () => {
    const used = new Set<string>();
    const add = (re: RegExp, t: string) => {
      for (const m of t.matchAll(re)) used.add(m[1]!);
    };
    for (const t of [...sources, page]) {
      add(/\bI\(\s*['"]([a-z0-9-]+)['"]/g, t); // I('name')
      add(/\bic:\s*['"]([a-z0-9-]+)['"]/g, t); // ic:'name'
      add(/#i-([a-z0-9-]+)/g, t); // <use href="#i-name">
    }
    // lists of names: the task icons, the icon-motion map, the bottom bar
    const tic = /const TICONS=\[([^\]]*)\]/.exec(sources.join("\n"));
    for (const m of tic![1]!.matchAll(/'([a-z0-9-]+)'/g)) used.add(m[1]!);
    const ica = /const ICA=\{([^}]*)\}/.exec(sources.join("\n"))!;
    for (const m of ica[1]!.matchAll(/(?:^|,)\s*'?([a-z0-9-]+)'?:/g)) used.add(m[1]!);
    const nav = /\[\['office','([a-z0-9-]+)'[^\]]*\],\['tasks','([a-z0-9-]+)'[^\]]*\],\['rules','([a-z0-9-]+)'/.exec(sources.join("\n"))!;
    for (const i of [1, 2, 3]) used.add(nav[i]!);
    expect(used.size).toBeGreaterThan(80);
    const missing = [...used].filter((n) => !ICON_NAMES.includes(n));
    expect(missing).toEqual([]);
  });
});
