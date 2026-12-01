/**
 * LEGO PARITY T1 — the ONE colour change the owner accepted (docs/lego/parity/T1/NOTES.md): S5 darkened the six piece colours that carry white text (`--get --proc --ai --ppl --out --no`, same hue, a few lightness
 * steps down, light AND dark) so the text on them reads at >= 4.5:1. The mockup keeps the lighter originals, so every flat fill of those pieces is a "difference" the owner decided to keep.
 *
 * The exemption is DATA, derived mechanically from the two stylesheets (`src/lego/lego.css` = the mockup's tokens, `src/lego/contrast.css` = S5's overrides) so it cannot drift: for each theme, one
 * `{ mockup, site, why }` pair per piece variable the contrast sheet overrides. It is NOT a tolerance: a pixel is equal only when (mockup pixel, site pixel) is one of those pairs (within the existing
 * per-channel tolerance); any other colour difference still counts. Pure: no I/O (the caller reads the two files).
 *
 * The same pair also covers the fill where it is only partly there (parity-lib.ts `blend`): the icon tile (white at 20 % over the fill), the anti-aliased edge of white text and white chips on it and the soft shade under
 * a chip are the SAME `α` of white (or black) over the mockup's colour on one side and over S5's colour on the other. That is derived from the pair, never a second list, and the report counts it apart (`white`, `black`).
 */

export type ThemeName = "light" | "dark";

/** One accepted difference: where the mockup paints `mockup`, the site paints `site`. */
export interface ExemptPair {
  /** `#RRGGBB` of the mockup's token */
  mockup: string;
  /** `#RRGGBB` of the site's (S5) token */
  site: string;
  why: string;
}

/** The piece variables S5 darkened: the ones that are a fill behind white text. Anything else in the contrast sheet is never exempted. */
export const PIECE_VARS = ["get", "proc", "ai", "ppl", "out", "no"] as const;

const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The `selector { body }` rules of a flat stylesheet (no nesting in these two files). */
function rules(css: string): { selector: string; body: string }[] {
  return [...stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
}

const isDark = (selector: string): boolean => /html\.dark\s+\.lego|html\[data-theme="dark"\]\s+\.lego/.test(selector);
const isLight = (selector: string): boolean => selector === ".lego";

/** `--name:#RRGGBB` of the piece variables in a rule body (upper-cased). */
function pieceVars(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of PIECE_VARS) {
    const m = body.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})\\b`));
    if (m) out[name] = m[1]!.toUpperCase();
  }
  return out;
}

/** The piece variables of a theme in a stylesheet: the rules for that theme, merged in source order (a later rule wins, as in the cascade). */
export function pieceTokens(css: string, theme: ThemeName): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rules(css)) if (theme === "dark" ? isDark(r.selector) : isLight(r.selector)) Object.assign(out, pieceVars(r.body));
  return out;
}

/**
 * The accepted pairs of a theme: for every piece variable the contrast sheet overrides, the mockup's original value and S5's. Pairs whose two colours are the same are left out. Nothing else is derived.
 * @param legoCss the mockup's tokens (`src/lego/lego.css`)
 * @param contrastCss S5's overrides (`src/lego/contrast.css`)
 */
export function exemptPairs(legoCss: string, contrastCss: string, theme: ThemeName): ExemptPair[] {
  const base = pieceTokens(legoCss, theme);
  const over = pieceTokens(contrastCss, theme);
  const pairs: ExemptPair[] = [];
  for (const name of PIECE_VARS) {
    const mockup = base[name];
    const site = over[name];
    if (!mockup || !site || mockup === site) continue;
    pairs.push({ mockup, site, why: `--${name} (${theme}): S5 darkened the piece colour so the white text on it reads at >= 4.5:1 (same hue)` });
  }
  return pairs;
}

export type Rgb = [number, number, number];
export const hexToRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
