/**
 * WORLD · S4 — THE FACE OF THE 3D WORLD'S LETTERING. The signs, the name tags and the screens of the map are painted on canvases in Changa (the site's display face). The page no longer asks the browser for Changa on every route (`preload: false` in
 * the root layout: a route that draws no text in it, like the tasks screen, never downloads it), so the office asks for it itself: `warmWorld()` starts the request with the page's own script (the file is 23 KB per script, one for Arabic and one for Latin
 * letters), and `World3D` waits for it (at most `FONT_WAIT_MS`) before it builds anything that measures text, so a name tag is as wide as it was when the file came with the page. No three.js here: `warm.ts` takes this file.
 */

/** The face of the site for what is drawn on a canvas (Changa, from the page's own font variable). */
export function fontFace(): string {
  if (typeof document === "undefined") return "sans-serif";
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-changa").trim();
  return `${v ? `${v}, ` : ""}"Changa", "IBM Plex Sans Arabic", sans-serif`;
}

/** Letters of both scripts the map draws (so the browser takes the Arabic file and the Latin one). */
export const FONT_SAMPLE = "مكتب النظام ابتثجحخدذرزسشصضطظعغفقكلمنهويةى ABCabc 0123456789";
/** The weights the map's canvases use (all three come from the same two files). */
export const FONT_WEIGHTS = ["500", "700", "800"] as const;
/** How long the map's first build waits for the face on a bad line; after that it draws with what it has and repaints the signs when the face arrives. */
export const FONT_WAIT_MS = 1500;

let asked: Promise<void> | null = null;

/** Starts (once) the download of Changa for the map and resolves when it is in (or could not come). */
export function loadWorldFont(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return Promise.resolve();
  if (!asked) {
    const v = getComputedStyle(document.documentElement).getPropertyValue("--font-changa").trim();
    // only the site's face itself: the whole list of fontFace() would also ask for the fallback faces
    const family = v || '"Changa"';
    asked = Promise.all(FONT_WEIGHTS.map((w) => document.fonts.load(`${w} 40px ${family}`, FONT_SAMPLE))).then(
      () => undefined,
      () => undefined,
    );
  }
  return asked;
}

/** `loadWorldFont()`, but never for longer than `FONT_WAIT_MS`. */
export function worldFontReady(): Promise<void> {
  return Promise.race([loadWorldFont(), new Promise<void>((res) => setTimeout(res, FONT_WAIT_MS))]);
}
