/**
 * LEGO PARITY · the mockup's stylesheet, scoped under `.lego` (D113).
 *
 * `buildLegoCss(source)` takes docs/lego/world-pack/mockup/src/style.css (the mockup's own <style>, byte for byte) and returns the stylesheet the site loads
 * inside `<LegoRoot>` only. Pure and deterministic; `scripts/build-lego-css.mjs` writes it to src/lego/lego.css and tests/lego-css.test.ts regenerates it in memory
 * and compares, so the committed file can never drift from the mockup.
 *
 * What changes (and ONLY this — class names, values, @media, @keyframes bodies stay the mockup's):
 *  - every selector gets the `.lego ` prefix (a descendant of the root): `.btn` → `.lego .btn`, `#app` → `.lego #app`, `*` → `.lego,.lego *`,
 *    `button` → `.lego button`. One class is added to EVERY rule, so the order of specificity between the mockup's rules is the same as in the mockup.
 *  - `:root{vars}` → `.lego{vars}` (the light set). `:root[data-theme="dark"]{vars}` → `html.dark .lego,html[data-theme="dark"] .lego{vars}`: the SITE marks the dark
 *    theme with the `dark` class on <html> (src/components/theme/theme-provider.tsx), so the dark set follows it. The OS-scheme block
 *    (`@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){…}}`) is dropped: the site's theme comes from the owner's cookie, never from the OS.
 *  - `html,body{height:100%}` / `body{…overflow:hidden}` → `.lego{min-height:100%}` and no `overflow:hidden`: the root is a <div> inside the site's page, which scrolls itself.
 *  - `--font` starts with `var(--font-baloo)` (the next/font face of src/lego/font.ts) and keeps the mockup's stack after it.
 *  - a short block at the END (`SITE_ADAPT`) paints the root with `--floor` (what the mockup shows inside its `#app` column; the mockup's `body` colour only shows beside that column on a desktop), and undoes the global rules of the site (the body's letter-spacing / text-rendering / font smoothing, and two more) that would otherwise reach into `.lego`: titles wear the display face (`h1,h2,h3{font-family:var(--font-display)}` in globals.css; the mockup's
 *    titles inherit the page face) and the site's focus ring (a Tailwind `ring` on `*:focus-visible`; the mockup has only its own 3px outline).
 *  - the keyframes `pulse` and `spin` are named `lego-pulse` / `lego-spin` (the other names stay): Tailwind emits keyframes with those two names, and keyframes are global.
 */
import postcss, { type AtRule, type ChildNode, type Rule } from "postcss";

export const LEGO_CSS_SOURCE = "docs/lego/world-pack/mockup/src/style.css";
export const LEGO_CSS_FILE = "src/lego/lego.css";

/** Keyframes that would collide with Tailwind's own (keyframes are global): mockup name → site name. */
export const RENAMED_KEYFRAMES: Readonly<Record<string, string>> = { pulse: "lego-pulse", spin: "lego-spin" };

const HEADER = `/* GENERATED — do not edit. Source: ${LEGO_CSS_SOURCE} (the mockup the owner approved), scoped under .lego by scripts/lego-css.ts.
   Regenerate: npx tsx scripts/build-lego-css.mjs   ·   tests/lego-css.test.ts fails while this file differs from what the script writes. */\n`;

/** Appended after the mockup's rules: what the site's own global rules would otherwise change inside `.lego`. */
export const SITE_ADAPT = `
/* the site's globals, undone inside .lego (scripts/lego-css.ts · SITE_ADAPT) */
.lego{background:var(--floor)}
.lego h1,.lego h2,.lego h3{font-family:inherit}
/* the site's body tightens the letters (-0.011em), asks for legibility kerning and smooths the glyphs; the mockup's text is plain: the same face laid out the same way */
.lego{letter-spacing:normal;text-rendering:auto;-webkit-font-smoothing:auto;-moz-osx-font-smoothing:auto}
/* the mockup's icon «flash of light» (.flash{opacity:0;background:#fff}) shares its class name with the rules strip's green flash (.rlive.flash): the strip would stay invisible after its first flash */
.lego .rlive.flash{opacity:1;background:var(--paper)}
.lego :focus-visible{--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000}
/* the mockup draws its sheet, scrim and toast inside a phone-sized frame (position:absolute); on the site the frame is the window */
.lego #scrim,.lego #sheet,.lego #toast{position:fixed}
.lego #sheet{max-width:560px;margin-inline:auto;max-height:88vh}
.lego #toast{max-width:560px;margin-inline:auto}
`;

const DARK_SET = ['html.dark .lego', 'html[data-theme="dark"] .lego'];

/** The selectors a mockup selector becomes. */
export function scopeSelector(sel: string): string[] {
  const s = sel.trim();
  if (s === ":root") return [".lego"];
  if (s === ':root[data-theme="dark"]') return DARK_SET;
  if (/^:root/.test(s)) throw new Error(`lego-css: an unhandled :root selector «${s}»`);
  if (s === "html" || s === "body") return [".lego"];
  if (/^(?:html|body)(?![\w-])/.test(s)) throw new Error(`lego-css: an unhandled html/body selector «${s}»`);
  if (s === "*") return [".lego", ".lego *"];
  // the mockup puts `dir="rtl"` on <html>, an ANCESTOR of every rule; here `.lego` carries it itself, so `[dir=rtl] .x` must match under `.lego[dir=rtl]` too (P6: the rules' scan band sat in the middle of the card)
  if (s.startsWith("[dir=rtl]")) return [`.lego ${s}`, `.lego${s}`];
  return [`.lego ${s}`];
}

const isShellRule = (rule: Rule): boolean => rule.selectors.every((s) => s.trim() === "html" || s.trim() === "body");

function renameKeyframeRefs(value: string): string {
  let v = value;
  for (const [from, to] of Object.entries(RENAMED_KEYFRAMES)) v = v.replace(new RegExp(`(^|[\\s,])${from}(?=[\\s,;]|$)`, "g"), `$1${to}`);
  return v;
}

function scopeRule(rule: Rule): void {
  if (isShellRule(rule)) {
    rule.walkDecls((d) => {
      if (d.prop === "overflow") d.remove();
      else if (d.prop === "height") d.prop = "min-height";
    });
  }
  rule.walkDecls((d) => {
    if (d.prop === "animation" || d.prop === "animation-name") d.value = renameKeyframeRefs(d.value);
    if (d.prop === "--font" && !d.value.startsWith("var(--font-baloo)")) d.value = `var(--font-baloo),${d.value}`;
  });
  const out: string[] = [];
  for (const sel of rule.selectors) for (const x of scopeSelector(sel)) if (!out.includes(x)) out.push(x);
  rule.selectors = out;
}

function scopeNodes(nodes: ChildNode[]): void {
  for (const node of [...nodes]) {
    if (node.type === "rule") scopeRule(node);
    else if (node.type === "atrule") scopeAtRule(node);
  }
}

function scopeAtRule(at: AtRule): void {
  const name = at.name.toLowerCase();
  if (name === "media") {
    // the OS-scheme block is dropped (the site's dark is the `dark` class on <html>)
    if (/prefers-color-scheme\s*:\s*dark/.test(at.params)) {
      at.remove();
      return;
    }
    scopeNodes(at.nodes ?? []);
  } else if (name === "keyframes") {
    const to = RENAMED_KEYFRAMES[at.params.trim()];
    if (to) at.params = to;
  }
  // @property and anything else stays as it is (a registered property is global and `--ang` is the mockup's own)
}

/** The mockup stylesheet → the `.lego`-scoped one (with the generated header). */
export function buildLegoCss(source: string): string {
  const root = postcss.parse(source.replace(/\r\n/g, "\n").trim() + "\n");
  scopeNodes(root.nodes);
  return HEADER + root.toString().replace(/^\n+/, "").replace(/\s+$/, "") + "\n" + SITE_ADAPT;
}

/** Every selector of the stylesheet that is outside `.lego` (the check the test runs): at the top level and inside @media. */
export function unscopedSelectors(css: string): string[] {
  const bad: string[] = [];
  const check = (nodes: ChildNode[]): void => {
    for (const n of nodes) {
      if (n.type === "rule") for (const s of n.selectors) if (!/^(?:html(?:\.dark|\[data-theme="dark"\]) )?\.lego(?![\w-])/.test(s.trim())) bad.push(s.trim());
      if (n.type === "atrule" && n.name.toLowerCase() === "media") check(n.nodes ?? []);
    }
  };
  check(postcss.parse(css).nodes);
  return bad;
}

/** The names of the @keyframes of a stylesheet. */
export function keyframeNames(css: string): string[] {
  const names: string[] = [];
  postcss.parse(css).walkAtRules((a) => {
    if (a.name.toLowerCase() === "keyframes") names.push(a.params.trim());
  });
  return names;
}
