import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGO_CSS_FILE, LEGO_CSS_SOURCE, buildLegoCss, keyframeNames, scopeSelector, unscopedSelectors } from "../scripts/lego-css";

const read = (f: string) => readFileSync(f, "utf8");
const css = read(LEGO_CSS_FILE);

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? cssFiles(p) : n.endsWith(".css") ? [p] : [];
  });
}

describe("lego.css (the mockup's stylesheet under .lego)", () => {
  it("is exactly what scripts/build-lego-css.mjs writes from the mockup (it never drifts)", () => {
    expect(css).toBe(buildLegoCss(read(LEGO_CSS_SOURCE)));
  });
  it("the mockup's style.css and the <style> of index.html are the same stylesheet", () => {
    const html = read("docs/lego/world-pack/mockup/index.html");
    const inline = /<style[^>]*>([\s\S]*?)<\/style>/.exec(html)![1]!;
    expect(inline.trim()).toBe(read(LEGO_CSS_SOURCE).trim());
  });
  it("every selector starts with .lego (also inside @media), so nothing leaks onto the other pages", () => {
    expect(unscopedSelectors(css)).toEqual([]);
    expect(css).not.toMatch(/\n(?:body|:root|html(?=[ ,{]))/);
  });
  it("the light set is on .lego and the dark set follows the site's dark theme (html.dark / data-theme)", () => {
    expect(css).toMatch(/\.lego\{[\s\S]*?--floor:#F1F2F9/);
    expect(css).toMatch(/html\.dark \.lego,html\[data-theme="dark"\] \.lego\{[\s\S]*?--floor:#0D0F17/);
    expect(css).not.toContain("prefers-color-scheme");
  });
  it("the face is the next/font variable first, the mockup's stack after it", () => {
    expect(css).toContain('--font:var(--font-baloo),"Baloo Bhaijaan 2"');
  });
  it("keeps the @media rules and every keyframe of the mockup (two are renamed because Tailwind owns those names)", () => {
    const src = read(LEGO_CSS_SOURCE);
    const mine = keyframeNames(css);
    const theirs = keyframeNames(src).map((n) => (n === "pulse" ? "lego-pulse" : n === "spin" ? "lego-spin" : n));
    expect(mine).toEqual(theirs);
    expect(css).toContain("@media (prefers-reduced-motion:reduce)");
    expect(css).toContain("@media (min-width:560px)");
    expect(css).not.toMatch(/animation:(?:pulse|spin)\b/);
  });
  it("no keyframe of the lego sheet has the name of a keyframe the site already has", () => {
    const site = cssFiles("src").filter((f) => !f.endsWith("src/lego/lego.css")).flatMap((f) => keyframeNames(read(f)));
    const clash = keyframeNames(css).filter((n) => site.includes(n));
    expect(clash).toEqual([]);
    // and Tailwind's own
    expect(keyframeNames(css).filter((n) => ["spin", "ping", "pulse", "bounce"].includes(n))).toEqual([]);
  });
  it("scopes the selector forms the mockup uses", () => {
    expect(scopeSelector(":root")).toEqual([".lego"]);
    expect(scopeSelector("*")).toEqual([".lego", ".lego *"]);
    expect(scopeSelector("#app")).toEqual([".lego #app"]);
    expect(scopeSelector("button")).toEqual([".lego button"]);
    expect(scopeSelector(".tc .mc i.cur::before")).toEqual([".lego .tc .mc i.cur::before"]);
    expect(() => scopeSelector(":root:not([data-theme])")).toThrow();
  });
  it("the page shell rules do not freeze the page (no overflow:hidden on the root, min-height instead of height)", () => {
    expect(css).toMatch(/\.lego\{min-height:100%\}/);
    expect(css).not.toMatch(/\.lego\{[^}]*overflow:hidden/);
  });
  it("undoes the site's title face and focus ring inside .lego", () => {
    expect(css).toContain(".lego{background:var(--floor)}");
    expect(css).toContain(".lego h1,.lego h2,.lego h3{font-family:inherit}");
    expect(css).toContain("--tw-ring-shadow:0 0 #0000");
    expect(unscopedSelectors(css)).toEqual([]);
  });
  it("is imported only by the lego root, never by globals.css or a layout", () => {
    const importers: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = path.join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(tsx?|css)$/.test(n) && /lego\.css/.test(read(p)) && !p.endsWith("lego.css")) importers.push(p.split(path.sep).join("/"));
      }
    };
    walk("src");
    expect(importers).toEqual(["src/lego/root.tsx"]);
  });
});
