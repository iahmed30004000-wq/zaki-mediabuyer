/**
 * LEGO PARITY P6 — THE MOCKUP NEXT TO THE SITE, with the same data, as a number.
 *
 *   NODE_PATH=$(npm root -g):$PWD/node_modules npx tsx scripts/parity-diff.ts <site-base-url> <out-dir> [--only office,rules] [--no-exempt | --exempt-flat-only]
 *
 * For every screen and both themes it opens the MOCKUP (docs/lego/world-pack/mockup/index.html, from the file system, navigated the way app.js does: the bottom bar's buttons) and the SITE's harness
 * (`/dev/parity/<screen>`: the same lego screens with the mockup's own seed data and no network, src/lego/fixtures), freezes both the same way (the clock, `Math.random`, animations and transitions, the
 * face), takes both screens' content at 390 px wide, counts the pixels that differ (`parity-lib.ts`: 10/255 per channel, the part under a mask is left out) and writes, under `<out-dir>/PARITY/`:
 *   <screen>-<light|dark>-{mockup,site-crop,diff,compare}.png · <screen>-<theme>-site.png (the site's own 390 × 844 screen, with its header and bar) · report.json
 * It exits with 1 when any screen differs by more than 2 %. It needs a RUNNING site (a dev server with MOCK_MODE=1 AUTH_REQUIRED=0 is enough) and Playwright's chromium; it is a script, not part of `npm test`.
 * What is left out of the count, and why, is the `MASKS` list below and docs/lego/shots/PARITY/NOTES.md.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp, { type Sharp } from "sharp";
import { exemptPairs } from "./parity-exempt";
import { THRESHOLD, diffRgba, percentOf, type Rect, type Rgba, type ScreenReport } from "./parity-lib";

interface Locator {
  screenshot(o?: { type?: "png" }): Promise<Buffer>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
  click(): Promise<void>;
  waitFor(o?: { timeout?: number }): Promise<void>;
}
interface Page {
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  evaluate<T = unknown>(fn: string | (() => T)): Promise<T>;
  addInitScript(s: string): Promise<void>;
  addStyleTag(o: { content?: string; url?: string }): Promise<unknown>;
  route(glob: string, h: (r: { request(): { url(): string }; fulfill(o: { path: string }): Promise<void> }) => Promise<void>): Promise<void>;
  locator(sel: string): Locator;
  screenshot(o?: { type?: "png" }): Promise<Buffer>;
  waitForTimeout(ms: number): Promise<void>;
}
interface Context {
  newPage(): Promise<Page>;
  addCookies(c: { name: string; value: string; url: string }[]): Promise<void>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o: { viewport: { width: number; height: number }; deviceScaleFactor: number; colorScheme: string; locale: string; timezoneId: string }): Promise<Context>;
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

const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith("--only="))?.slice(7) ?? (args.includes("--only") ? args[args.indexOf("--only") + 1] : "")) || "";
const NO_EXEMPT = args.includes("--no-exempt");
const FLAT_ONLY = args.includes("--exempt-flat-only");
const [baseArg, outArg] = args.filter((a) => !a.startsWith("--") && a !== only);
if (!baseArg || !outArg) {
  console.error("usage: npx tsx scripts/parity-diff.ts <site-base-url> <out-dir> [--only office,rules] [--no-exempt | --exempt-flat-only]");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const OUT = path.join(path.resolve(outArg), "PARITY");
const MOCKUP = "file://" + path.resolve("docs/lego/world-pack/mockup/index.html");
const CHARS = path.resolve("public/world/chars");
const VIEW = { width: 390, height: 844 };
/** The page's own root on the site: the lego root the route renders inside the shell's column. */
const SITE_ROOT = ".shl-main > .lego";
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const MAX_BYTES = 600 * 1024;
/** A pixel that differs is forgiven when the other image has a matching one within this many pixels (text edges are never sub-pixel identical); the strict figure is reported beside it. */
const RADIUS = 1;
/** The one colour change that is accepted (S5's darker piece colours under white text): derived from the two stylesheets, never typed here (scripts/parity-exempt.ts). */
const LEGO_CSS = readFileSync("src/lego/lego.css", "utf8");
const CONTRAST_CSS = readFileSync("src/lego/contrast.css", "utf8");
const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];
/** The site paints its theme from the cookie `mb_theme` (src/lib/themes/registry.ts); the mockup follows the browser's colour scheme. */
const THEME_COOKIE: Record<Theme, string> = { light: "zaki", dark: "zaki-dark" };

/** The moment both pages live in (the seed's goals are 2.1 days into their week at this time; src/lego/fixtures/time.ts): 02:24 in Amman. */
const FIXED_MS = Date.parse("2026-11-09T23:24:00.000Z");
const FREEZE_JS = `(() => {
  const FIXED = ${FIXED_MS}, RD = Date;
  class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(FIXED); } static now() { return FIXED; } }
  window.Date = FD;
  let s = 20260101; Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  window.setInterval = () => 0;
})();`;
const FREEZE_CSS = "#dock{position:static!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}nextjs-portal{display:none!important}";
const FACE_CSS = "https://fonts.googleapis.com/css2?family=Baloo+Bhaijaan+2:wght@400..800&display=swap";
/** A grey block of the same size on both sides where the map is: the mockup's is a three.js canvas (cdnjs, not reachable from the sandbox) or a flat drawing, the site's is the 3D world. */
const MAP_GREY = "grey";

interface Mask {
  /** the element, in the mockup and in the site (null = none on that side) */
  mockup: string | null;
  site: string | null;
  /** `hide` instead of a mask: an element that is only on the site is taken out of the page BEFORE the shot (so what comes after it lines up with the mockup) */
  hideSite?: string;
  /** the whole band of rows, from the element's top to the bottom of the page (a section that is only on one side) */
  band?: boolean;
  why: string;
}
interface ScreenSpec {
  id: string;
  /** go to the screen in the mockup (clicks, the way app.js does) */
  open: string;
  /** the element whose content is compared */
  mockupSel: string;
  siteUrl: string;
  masks: Mask[];
  /** the site's own 390 × 844 shot (`<screen>-<theme>-site.png`) is taken from this page instead (the office: the live harness, with the real 3D world, once it is loaded) */
  fullUrl?: string;
  /** runs in the mockup page after the screen is open (make it deterministic) */
  settleMockup?: string;
}
const SCREENS: ScreenSpec[] = [
  {
    id: "office",
    open: `document.querySelector('#nav [data-v="office"]').click()`,
    mockupSel: "#view",
    siteUrl: "/dev/parity/office",
    fullUrl: "/dev/parity/live?seg=office",
    masks: [
      { mockup: "#mapw .w3d", site: "#mapw .w3d", why: "the map: the mockup's is a three.js canvas (cdnjs, not reachable from the sandbox) or a flat drawing, the site's is the 3D world; both are replaced by the same grey block and that block is left out of the count" },
      { mockup: "#mlog", site: "#mlog", why: "the line under the map: the mockup writes who walks where from its own timers and `Math.random`, the site writes what the world snapshot says; both show «الكل بمكانه هلق» and are left out of the count" },
    ],
    // the map is replaced by the same grey block on both sides, and the three lines under it (the mockup writes who walks where from its timers and `Math.random`; the site writes what the world snapshot says) by the same line
    settleMockup: `(() => { const m = document.querySelector('#mapw'); const el = m && m.querySelector('.w3d, .mapsvg'); if (el) { const d = document.createElement('div'); d.className = 'w3d'; d.style.background = '${MAP_GREY}'; el.replaceWith(d); } const l = document.querySelector('#mlog'); if (l) l.innerHTML = '<li>الكل بمكانه هلق</li>'; })()`,
  },
  {
    id: "tasks",
    open: `document.querySelector('#nav [data-v="tasks"]').click()`,
    mockupSel: "#view",
    siteUrl: "/dev/parity/tasks",
    masks: [
      { mockup: '[data-a="reset"]', site: null, band: true, why: "«رجّع المثال متل ما كان» is the mockup's own reset of its sample data (it keeps its state in the browser); the site has no such button" },
      { mockup: null, site: null, hideSite: ".tkv-bar", why: "the owner asked for more ways to see the tasks (LEGO P7): the switch of views and the search by name (`.tkv-bar`, one wrapper) sit above the cards and exist only on the site; they are taken out of the page before the shot so the cards line up with the mockup's. Nothing else on this screen is hidden" },
    ],
  },
  {
    id: "builder",
    // the task's own page: the card of «جولة الليل للحملات» opened from the list
    open: `document.querySelector('#nav [data-v="tasks"]').click(); document.querySelector('.tc[data-id="t3"]').click()`,
    mockupSel: "#app",
    siteUrl: "/dev/parity/builder",
    masks: [{ mockup: null, site: null, hideSite: ".bld .sep, .bld .sep ~ *", why: "«آخر التشغيلات» and «كل التشغيلات والنتائج» (the task's last runs, and the link to all of them) are the site's own and sit under the chain; the mockup has no run history, so they are taken out of the page before the shot" }],
  },
  {
    id: "rules",
    open: `document.querySelector('#nav [data-v="rules"]').click()`,
    mockupSel: "#view",
    siteUrl: "/dev/parity/rules",
    masks: [{ mockup: null, site: "#goals", band: true, why: "«أهدافنا» sits under the rules on the site (the «+ هدف» of the office leads here and every goal is edited here); the mockup's rules screen has no goals, so the part is left out of the count" }],
  },
];
/** The site's own screens that have no mockup screen (the dashboard is the owner's «لوحة التحكم»): shown, never diffed. */
const SITE_ONLY = [{ id: "dashboard", url: "/dashboard" }];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const png = (img: Sharp) => img.png({ compressionLevel: 9 });

/** Writes a PNG under 600 KB: as it is, else with a palette, else smaller. Returns the bytes. */
async function save(file: string, input: Buffer | Sharp): Promise<number> {
  const base = Buffer.isBuffer(input) ? sharp(input) : input;
  const attempts = [() => png(base.clone()), () => base.clone().png({ compressionLevel: 9, palette: true, quality: 90 }), () => base.clone().png({ compressionLevel: 9, palette: true, colours: 64 })];
  let bytes = 0;
  for (const make of attempts) {
    await make().toFile(file);
    bytes = statSync(file).size;
    if (bytes <= MAX_BYTES) break;
  }
  return bytes;
}

const toRgba = async (b: Buffer): Promise<Rgba> => {
  const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
};

/** Both pages: the same frozen world. */
async function freeze(page: Page): Promise<void> {
  await page.addInitScript(FREEZE_JS);
}
async function settle(page: Page): Promise<void> {
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(`document.fonts.ready.then(() => Promise.all([400, 600, 700, 800].map((w) => document.fonts.load(w + ' 16px "Baloo Bhaijaan 2"', 'عAa'))))`);
  await page.waitForTimeout(400);
}

async function rectOf(page: Page, sel: string, within: string, band = false): Promise<Rect | null> {
  const r = await page.evaluate<Rect | null>(`(() => { const root = document.querySelector(${JSON.stringify(within)}); const el = document.querySelector(${JSON.stringify(sel)}); if (!root || !el) return null; const a = root.getBoundingClientRect(), b = el.getBoundingClientRect(); return ${band} ? { x: 0, y: b.top - a.top, w: a.width, h: a.height - (b.top - a.top) } : { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }; })()`);
  return r;
}

async function mockupShot(browser: Browser, spec: ScreenSpec, theme: Theme): Promise<{ png: Buffer; masks: Rect[] }> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, colorScheme: theme, locale: "ar", timezoneId: "Asia/Amman" });
  const page = await ctx.newPage();
  await page.route("**/chars/*.webp", (r) => r.fulfill({ path: path.join(CHARS, r.request().url().split("/").pop() ?? "") }));
  await freeze(page);
  await page.goto(MOCKUP, { waitUntil: "load" });
  await page.addStyleTag({ url: FACE_CSS }).catch(() => undefined);
  await page.addStyleTag({ content: "#app{height:auto!important;overflow:visible!important}#view{overflow:visible!important}" });
  await page.evaluate(spec.open);
  await page.waitForTimeout(300);
  if (spec.settleMockup) await page.evaluate(spec.settleMockup);
  await settle(page);
  const masks: Rect[] = [];
  for (const m of spec.masks) if (m.mockup) { const r = await rectOf(page, m.mockup, spec.mockupSel, !!m.band); if (r) masks.push(r); }
  const shot = await page.locator(spec.mockupSel).screenshot();
  await ctx.close();
  return { png: shot, masks };
}

/** Everything that is `position: fixed` on the site (the header, the bars, the helper button) is not part of the screen: it is hidden for the crop. */
const HIDE_FIXED = `document.querySelectorAll('body *').forEach((el) => { const p = getComputedStyle(el).position; if ((p === 'fixed' || p === 'sticky') && !el.closest('.shl-main')) el.style.setProperty('display', 'none', 'important'); })`;

/** The site's own screen as the owner sees it, 390 × 844: the page of `fullUrl`, with the real 3D world loaded when it has one. */
async function liveShot(browser: Browser, url: string, theme: Theme): Promise<Buffer> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, colorScheme: theme, locale: "ar", timezoneId: "Asia/Amman" });
  await ctx.addCookies([{ name: "mb_theme", value: THEME_COOKIE[theme], url: BASE }]);
  const page = await ctx.newPage();
  await page.goto(BASE + url, { waitUntil: "load", timeout: 180_000 });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (let i = 0; i < 240; i++) {
    if (await page.evaluate<boolean>(`!document.querySelector('[data-world="3d"]') || !document.querySelector('[data-world="3d"] p')`)) break;
    await sleep(250);
  }
  await sleep(2500);
  const shot = await page.screenshot();
  await ctx.close();
  return shot;
}

async function siteShots(browser: Browser, spec: ScreenSpec, theme: Theme): Promise<{ full: Buffer; crop: Buffer; masks: Rect[] }> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, colorScheme: theme, locale: "ar", timezoneId: "Asia/Amman" });
  await ctx.addCookies([{ name: "mb_theme", value: THEME_COOKIE[theme], url: BASE }]);
  const page = await ctx.newPage();
  await freeze(page);
  await page.goto(BASE + spec.siteUrl, { waitUntil: "load", timeout: 180_000 });
  await page.locator(SITE_ROOT).waitFor({ timeout: 120_000 });
  await settle(page);
  const full = await page.screenshot();
  await page.evaluate(HIDE_FIXED);
  for (const m of spec.masks) if (m.hideSite) await page.evaluate(`document.querySelectorAll(${JSON.stringify(m.hideSite)}).forEach((e) => e.style.setProperty('display', 'none', 'important'))`);
  const masks: Rect[] = [];
  for (const m of spec.masks) if (m.site) { const r = await rectOf(page, m.site, SITE_ROOT, !!m.band); if (r) masks.push(r); }
  const crop = await page.locator(SITE_ROOT).screenshot();
  await ctx.close();
  return { full: spec.fullUrl ? await liveShot(browser, spec.fullUrl, theme) : full, crop, masks };
}

/** The first screenful of each side by side: the mockup on the left, the site on the right. */
async function compare(mockup: Buffer, site: Buffer, file: string): Promise<number> {
  const slice = async (b: Buffer) => {
    const meta = await sharp(b).metadata();
    return sharp(b).extract({ left: 0, top: 0, width: Math.min(VIEW.width, meta.width ?? VIEW.width), height: Math.min(VIEW.height, meta.height ?? VIEW.height) }).toBuffer();
  };
  const [l, r] = await Promise.all([slice(mockup), slice(site)]);
  const img = sharp({ create: { width: VIEW.width * 2 + 12, height: VIEW.height, channels: 3, background: "#888888" } }).composite([
    { input: l, left: 0, top: 0 },
    { input: r, left: VIEW.width + 12, top: 0 },
  ]);
  return save(file, img);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  const reports: ScreenReport[] = [];
  const wanted = new Set(only.split(",").filter(Boolean));
  for (const spec of SCREENS) {
    if (wanted.size && !wanted.has(spec.id)) continue;
    for (const theme of THEMES) {
      const name = `${spec.id}-${theme}`;
      const m = await mockupShot(browser, spec, theme);
      const s = await siteShots(browser, spec, theme);
      const a = await toRgba(m.png);
      const b = await toRgba(s.crop);
      const r = diffRgba(a, b, { masks: [...m.masks, ...s.masks], radius: RADIUS, exempt: NO_EXEMPT ? [] : exemptPairs(LEGO_CSS, CONTRAST_CSS, theme), blend: !FLAT_ONLY });
      await save(path.join(OUT, `${name}-mockup.png`), m.png);
      await save(path.join(OUT, `${name}-site-crop.png`), s.crop);
      await save(path.join(OUT, `${name}-site.png`), s.full);
      await save(path.join(OUT, `${name}-diff.png`), sharp(r.diff, { raw: { width: r.width, height: r.height, channels: 4 } }));
      await compare(m.png, s.crop, path.join(OUT, `${name}-compare.png`));
      const rep: ScreenReport = {
        screen: spec.id,
        theme,
        ratio: r.ratio,
        percent: percentOf(r.ratio),
        strictPercent: percentOf(r.strictRatio),
        differing: r.differing,
        counted: r.counted,
        masked: r.masked,
        exempted: r.exempted,
        mockup: { width: a.width, height: a.height },
        site: { width: b.width, height: b.height },
        masks: spec.masks.map((x) => x.why),
        pass: r.ratio <= THRESHOLD,
      };
      reports.push(rep);
      console.log(`${rep.pass ? "OK  " : "FAIL"} ${name.padEnd(14)} ${rep.percent.padStart(7)} (strict ${rep.strictPercent})  mockup ${a.width}x${a.height}  site ${b.width}x${b.height}  masked ${r.masked}  exempted ${r.exempted.reduce((n, e) => n + e.flat, 0)}px flat + ${r.exempted.reduce((n, e) => n + e.white + e.black, 0)}px blend${m.masks.length + s.masks.length ? ` ${JSON.stringify([...m.masks, ...s.masks].map((x) => [x.x, Math.round(x.y), x.w, Math.round(x.h)]))}` : ""}`);
    }
  }
  for (const s of SITE_ONLY) {
    if (wanted.size && !wanted.has(s.id)) continue;
    for (const theme of THEMES) {
      const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, colorScheme: theme, locale: "ar", timezoneId: "Asia/Amman" });
      await ctx.addCookies([{ name: "mb_theme", value: THEME_COOKIE[theme], url: BASE }]);
      const page = await ctx.newPage();
      await freeze(page);
      await page.goto(BASE + s.url, { waitUntil: "load", timeout: 180_000 });
      await sleep(1500);
      await settle(page);
      await save(path.join(OUT, `${s.id}-${theme}-site.png`), await page.screenshot());
      await ctx.close();
      console.log(`SHOT ${s.id}-${theme}-site.png (no mockup screen: site only)`);
    }
  }
  await browser.close();
  writeFileSync(path.join(OUT, "report.json"), JSON.stringify({ threshold: THRESHOLD, tolerance: 10, radius: RADIUS, exemptNote: "only the piece colours S5 darkened for white text, as explicit pairs derived from lego.css + contrast.css (scripts/parity-exempt.ts), the flat fill and the same share of white/black over it (tile, edges, shade); every other difference counts; the tolerance and the 2 % gate are unchanged", view: VIEW, at: new Date(FIXED_MS).toISOString(), screens: reports }, null, 2) + "\n");
  const failed = reports.filter((r) => !r.pass);
  console.log(failed.length ? `\n${failed.length} screen(s) over ${percentOf(THRESHOLD)}` : `\nall ${reports.length} screens within ${percentOf(THRESHOLD)}`);
  process.exit(failed.length ? 1 : 0);
}

void main();
