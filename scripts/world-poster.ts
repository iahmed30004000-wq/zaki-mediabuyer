/**
 * WORLD · S3 — draws the POSTER of the office: the picture the office page shows at once while the 3D world is still coming (public/world/poster-light.webp and poster-dark.webp).
 *
 *   MOCK_MODE=1 AUTH_REQUIRED=0 npx next dev -p 3323        (another terminal)
 *   npx tsx scripts/world-poster.ts [base-url=http://localhost:3323] [--out=public/world] [--max-kb=40]
 *
 * It opens `/dev/poster` (the REAL 3D world at its default camera, with no desks and no rooms: the empty home office, no characters, no names, no text of anybody's data), takes the canvas at the size of a phone's map box (380 × 560 css px, drawn at 2 ×),
 * and encodes it with sharp as WebP, lowering the quality until the file is under `--max-kb`. Motion is switched off in the browser (`reducedMotion`) so the camera does not drift and the steam stands still: the picture is the world's «home» view.
 * WebGL needs the ANGLE / SwiftShader flags (a software renderer). Run it again whenever the office furniture or its colours change; the files are in git and kept by the browser for a year (`/world/*`).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { POSTER_SIZE } from "../src/components/ui/world/poster";

interface Locator {
  first(): Locator;
  waitFor(o?: { timeout?: number }): Promise<void>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
}
interface Page {
  addStyleTag(o: { content: string }): Promise<unknown>;
  screenshot(o: { clip: { x: number; y: number; width: number; height: number } }): Promise<Buffer>;
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  locator(sel: string): Locator;
  waitForTimeout(ms: number): Promise<void>;
  on(ev: "pageerror", cb: (e: Error) => void): void;
}
interface Ctx {
  newPage(): Promise<Page>;
  addCookies(c: { name: string; value: string; url: string }[]): Promise<void>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o?: Record<string, unknown>): Promise<Ctx>;
  close(): Promise<void>;
}
function loadPlaywright(): { chromium: { launch(o?: { args?: string[] }): Promise<Browser> } } {
  const req = createRequire(import.meta.url);
  try {
    return req("playwright");
  } catch {
    const root = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
    return req(path.join(root, "playwright"));
  }
}
const { chromium } = loadPlaywright();

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const BASE = (args.find((a) => !a.startsWith("--")) ?? "http://localhost:3323").replace(/\/$/, "");
const OUT = path.resolve(flag("out") ?? "public/world");
const MAX_KB = Number(flag("max-kb") ?? 40);
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const THEMES = [
  { name: "light", cookie: "zaki" },
  { name: "dark", cookie: "zaki-dark" },
] as const;
/** the box of a phone: 380 css px wide (the page is 364 and the box has 8 px out on each side) and 560 high; one and a half times that in pixels */
const VIEW = { width: 380, height: 900 };
const RATIO = POSTER_SIZE.width / 380;

async function encode(png: Buffer): Promise<{ webp: Buffer; quality: number }> {
  const base = sharp(png).resize(POSTER_SIZE.width, POSTER_SIZE.height, { fit: "fill" });
  let last = { webp: Buffer.alloc(0), quality: 0 };
  for (let q = 82; q >= 20; q -= 4) {
    const webp = await base.clone().webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
    last = { webp, quality: q };
    if (webp.length <= MAX_KB * 1024) break;
  }
  return last;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  try {
    for (const t of THEMES) {
      const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: RATIO, reducedMotion: "reduce", locale: "ar" });
      await ctx.addCookies([{ name: "mb_theme", value: t.cookie, url: BASE }]);
      const page = await ctx.newPage();
      page.on("pageerror", (e) => console.error("page error:", e.message));
      await page.goto(`${BASE}/dev/poster`, { waitUntil: "load", timeout: 180_000 });
      // the canvas alone: no zoom buttons, no hint, no rounded corners (the picture is clipped to the box by the page that shows it)
      await page.addStyleTag({ content: '[data-world="3d"]{border-radius:0 !important} [data-world="3d"] > :not(canvas){display:none !important}' });
      const canvas = page.locator('[data-poster-stage] canvas').first();
      await canvas.waitFor({ timeout: 120_000 });
      // the rest of the office (the screens, the lamps) is built after the first frame, one piece per turn, and the page's font paints the sign: give it time, then one more frame
      await page.waitForTimeout(6000);
      const box = await canvas.boundingBox();
      if (!box) throw new Error("the canvas has no box");
      const png = await page.screenshot({ clip: box });
      const { webp, quality } = await encode(png);
      const file = path.join(OUT, `poster-${t.name}.webp`);
      writeFileSync(file, webp);
      console.log(`${file}: ${POSTER_SIZE.width}×${POSTER_SIZE.height} · ${(webp.length / 1024).toFixed(1)} KB · quality ${quality}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
void main();
