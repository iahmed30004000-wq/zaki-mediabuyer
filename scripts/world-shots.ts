/**
 * LANE W6-tests-shots — the screenshots of the living office, one set per block (W1…W6), 390 × 844, light and dark, and the proof sheet beside them.
 *
 *   npx tsx scripts/world-shots.ts <base-url> <out-dir>        e.g.  npx tsx scripts/world-shots.ts http://localhost:3140 docs/lego/shots
 *
 * It opens a RUNNING site (a dev server with MOCK_MODE=1 AUTH_REQUIRED=0 is enough: it never signs in, never bypasses anything, never writes to the site) in Playwright chromium and writes
 * `<out-dir>/W<n>/<what>-<light|dark>.png` plus `<out-dir>/shots.json` with: every console error (there must be none), whether `[data-world="3d"]` / `[data-world="flat"]` showed up where expected,
 * the frame rate of the software renderer (it says nothing about a phone), and which asset files answered. A PNG over ~600 KB is taken again at a CSS pixel (one device pixel per pixel).
 * WebGL needs the ANGLE / SwiftShader flags below; the flat fallback is taken in a SECOND browser with WebGL switched off.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ASSETS } from "../src/components/ui/world/assets";

/** The little of Playwright this script uses (the package is installed globally in the sandbox, not a dependency of the site, so its types are not at hand). */
interface Locator {
  first(): Locator;
  waitFor(o?: { timeout?: number }): Promise<void>;
  click(): Promise<void>;
  count(): Promise<number>;
  textContent(): Promise<string | null>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
}
interface Page {
  on(ev: "console", cb: (m: { type(): string; text(): string }) => void): void;
  on(ev: "pageerror", cb: (e: Error) => void): void;
  url(): string;
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<{ status(): number } | null>;
  evaluate<T = unknown>(fn: string | (() => T)): Promise<T>;
  waitForSelector(sel: string, o?: { timeout?: number }): Promise<unknown>;
  screenshot(o: { path: string; scale?: "device" | "css" }): Promise<unknown>;
  locator(sel: string, o?: { hasText?: string }): Locator;
  getByLabel(text: string, o?: { exact?: boolean }): Locator;
  getByText(text: string, o?: { exact?: boolean }): Locator;
  getByRole(role: string, o?: { name?: string | RegExp }): Locator;
  keyboard: { press(key: string): Promise<void> };
  mouse: { move(x: number, y: number, o?: { steps?: number }): Promise<void>; down(): Promise<void>; up(): Promise<void> };
}
interface BrowserContext {
  newPage(): Promise<Page>;
  addCookies(c: { name: string; value: string; url: string }[]): Promise<void>;
  request: { get(url: string): Promise<{ status(): number }> };
}
interface Browser {
  newContext(o?: { viewport?: { width: number; height: number }; deviceScaleFactor?: number; colorScheme?: string; locale?: string }): Promise<BrowserContext>;
  close(): Promise<void>;
}
/** Playwright is installed globally in the sandbox: try the package, then the global modules folder. */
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

const [baseArg, outArg] = process.argv.slice(2);
if (!baseArg || !outArg) {
  console.error("usage: npx tsx scripts/world-shots.ts <base-url> <out-dir>");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const OUT = path.resolve(outArg);

const VIEW = { width: 390, height: 844 };
const MAX_BYTES = 600 * 1024;
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const NO_WEBGL_ARGS = ["--disable-gpu", "--disable-webgl", "--disable-3d-apis", "--disable-software-rasterizer"];
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];

interface ShotRecord {
  file: string;
  what: string;
  bytes: number;
  retakenSmaller: boolean;
}
const shots: ShotRecord[] = [];
const consoleErrors: { where: string; text: string }[] = [];
/** Errors the dev server prints for a page that needs the database when it runs with none (MOCK_MODE): listed apart, they are not the world's. */
const noDbErrors: { where: string; text: string }[] = [];
let noDbPage: string | null = null;
const checks: Record<string, unknown> = {};
const fps: Record<string, number> = {};

/** The site paints its theme from the cookie `mb_theme` (src/lib/themes/registry.ts), not from the browser's colour scheme: set both. */
const THEME_FOR: Record<Scheme, string> = { light: "zaki", dark: "zaki-dark" };
async function newContext(browser: Browser, scheme: Scheme): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, colorScheme: scheme, locale: "ar" });
  await ctx.addCookies([{ name: "mb_theme", value: THEME_FOR[scheme], url: BASE }]);
  return ctx;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A new page of the context that writes every console error and every uncaught error to the list, under where it happened. */
async function open(ctx: BrowserContext, label: string): Promise<Page> {
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const e = { where: `${label} ${page.url().replace(BASE, "") || "/"}`, text: m.text().slice(0, 300) };
    (noDbPage && page.url().includes(noDbPage) && /Prisma|PrismaClient/.test(m.text()) ? noDbErrors : consoleErrors).push(e);
  });
  page.on("pageerror", (e: Error) => consoleErrors.push({ where: `${label} ${page.url().replace(BASE, "") || "/"}`, text: `uncaught: ${e.message.slice(0, 300)}` }));
  return page;
}

/** Writes `W<n>/<what>-<scheme>.png`, shrunk to CSS pixels when the picture is over the limit. */
async function shot(page: Page, block: number, what: string, scheme: Scheme, note: string): Promise<void> {
  const dir = path.join(OUT, `W${block}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${what}-${scheme}.png`);
  await page.screenshot({ path: file, scale: "device" });
  let retaken = false;
  if (statSync(file).size > MAX_BYTES) {
    await page.screenshot({ path: file, scale: "css" });
    retaken = true;
  }
  const bytes = statSync(file).size;
  shots.push({ file: path.relative(OUT, file), what: note, bytes, retakenSmaller: retaken });
  console.log(`  ${path.relative(OUT, file)}  ${Math.round(bytes / 1024)} KB${retaken ? " (css px)" : ""}`);
}

const goto = async (page: Page, p: string) => {
  const r = await page.goto(BASE + p, { waitUntil: "load", timeout: 120_000 });
  if (!r || r.status() >= 400) console.warn(`  ! ${p} answered ${r?.status()}`);
  return r?.status() ?? 0;
};

/** The section «وين كل واحد هلق» at the top of the screen, just under the sticky header (a press on a button scrolls the page, so every shot of the world starts here). */
const toWorld = (page: Page) => page.evaluate(`(() => { document.querySelector('[data-tour="world"]')?.scrollIntoView({ block: "start" }); window.scrollBy(0, -92); })()`);

/** The world on /tasks: scrolled to the section and waited for the canvas. */
async function openWorld(page: Page): Promise<boolean> {
  await goto(page, "/tasks");
  await page.locator('[data-tour="world"]').first().waitFor({ timeout: 60_000 });
  await toWorld(page);
  const ok = await page.waitForSelector('[data-world="3d"] canvas', { timeout: 45_000 }).then(() => true).catch(() => false);
  await sleep(6000); // the models and the first frames
  await toWorld(page);
  return ok;
}

const press = async (page: Page, label: string, times: number) => {
  for (let i = 0; i < times; i++) {
    await page.getByLabel(label, { exact: true }).first().click();
    await sleep(450);
  }
  await sleep(1500);
};
/** Drag on the canvas (the map pans): from a share of its height to another. */
async function drag(page: Page, fromY: number, toY: number) {
  const box = await page.locator('[data-world="3d"] canvas').first().boundingBox();
  if (!box) return;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height * fromY);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height * toY, { steps: 18 });
  await page.mouse.up();
  await sleep(1800);
}

async function measureFps(page: Page, label: string, ms = 3000) {
  // a string, not a function: tsx would wrap named functions in a helper the page does not have
  fps[label] = await page.evaluate(`new Promise((res) => {
    let n = 0;
    const t0 = performance.now();
    const tick = (t) => {
      n++;
      if (t - t0 >= ${ms}) res(Math.round((n * 10000) / (t - t0)) / 10);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })`) as number;
}

async function webglBlocks(scheme: Scheme) {
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  const ctx = await newContext(browser, scheme);
  try {
    const page = await open(ctx, `3d-${scheme}`);

    // ── W1 · the 3D world itself, at its default zoom
    const has3d = await openWorld(page);
    checks[`world3d-${scheme}`] = { expected: "3d", gotCanvas: has3d, flatPresent: (await page.locator('[data-world="flat"]').count()) > 0 };
    checks[`theme-${scheme}`] = await page.evaluate(() => ({ dataTheme: document.documentElement.dataset.theme ?? null, dark: document.documentElement.classList.contains("dark") }));
    console.log(`[${scheme}] W1`);
    await measureFps(page, `default-${scheme}`);
    await toWorld(page);
    await sleep(600);
    await shot(page, 1, "world-default", scheme, "المكتب ثلاثي الأبعاد بوضعه الأول على صفحة المهام (3D world at its default zoom)");

    // ── W2 · the characters: zoomed in on the office
    console.log(`[${scheme}] W2`);
    await press(page, "قرّب", 2);
    await toWorld(page);
    await sleep(600);
    await shot(page, 2, "characters-close", scheme, "الشخصيات من قريب: اسم فوق كل واحد (the characters up close, name tags)");
    await press(page, "رجّع للمكتب", 1);
    await press(page, "بعّد", 1);
    await toWorld(page);
    await sleep(600);
    await shot(page, 2, "office-wide", scheme, "المكتب كله بصفّ الوكلاء والموظفين (the whole office, the desks in a row)");

    // ── W3 · the rooms: zoomed out, panned to the rows of rooms
    console.log(`[${scheme}] W3`);
    await press(page, "بعّد", 3);
    await toWorld(page);
    await sleep(600);
    await shot(page, 3, "rooms-top", scheme, "تبعيد: الغرف بالصفوف تحت المكتب (zoomed out, the rooms under the office)");
    await drag(page, 0.8, 0.15);
    await toWorld(page);
    await sleep(600);
    await shot(page, 3, "rooms-rows", scheme, "سحب لصفوف الغرف: لوحات الأنظمة، الأسلاك، الشاشات (panned to the rows: signs, wires, screens)");
    await drag(page, 0.8, 0.2);
    await toWorld(page);
    await sleep(600);
    await shot(page, 3, "rooms-far", scheme, "أبعد صفوف الغرف بالشارع (the far rows of the street)");
    await measureFps(page, `rooms-${scheme}`);

    // the credits line, under the world
    console.log(`[${scheme}] W6 credits`);
    await page.evaluate(() => {
      const t = Array.from(document.querySelectorAll("p")).find((p) => p.textContent?.includes("Humaaans"));
      t?.scrollIntoView({ block: "center" });
    });
    await sleep(800);
    checks[`credits-${scheme}`] = await page.locator("p", { hasText: "Humaaans" }).first().textContent().catch(() => null);
    await shot(page, 6, "credits", scheme, "سطر الشكر تحت المكتب (the credits line)");

    // ── W4 · the tasks cards, the rules, a run
    console.log(`[${scheme}] W4`);
    await goto(page, "/tasks");
    await sleep(3000);
    await shot(page, 4, "tasks-top", scheme, "صفحة المهام: عدّادات وبطاقات القرار (the tasks page: counters and decision cards)");
    await goto(page, "/tasks/all");
    await sleep(2500);
    await shot(page, 4, "tasks-all", scheme, "كل المهام ببطاقات (all the tasks as cards)");
    // the rules page reads the database: with none (MOCK_MODE) the site shows its own error screen, so the sample of the same rows (/dev/rules) is taken too
    noDbPage = "/settings/rules";
    await goto(page, "/settings/rules");
    await sleep(2500);
    const rulesBroken = (await page.getByText("صار خطأ بهالصفحة").count()) > 0;
    checks[`rulesPage-${scheme}`] = rulesBroken ? "needs the database (the site's own error screen without one): /dev/rules sample shown instead" : "real page";
    if (!rulesBroken) await shot(page, 4, "rules", scheme, "صفحة القواعد (the rules page)");
    noDbPage = null;
    if (rulesBroken) {
      await goto(page, "/dev/rules");
      await sleep(2500);
    await shot(page, 4, "rules", scheme, "صفحة القواعد بالعيّنة المخترعة: الجُمل وأيقونات القواعد (the rules sample page: sentences and rule icons; /settings/rules needs the database)");
    }
    await goto(page, "/dev/run");
    await sleep(2500);
    await shot(page, 4, "run", scheme, "تشغيل مهمة: سلسلة القطع بحالاتها (a run: the chain of pieces and their states, an invented sample)");

    // ── W5 · the desk sheet, «اختار شخصية», the logo sheet (the owner's sample office: the real one needs a sign-in)
    console.log(`[${scheme}] W5`);
    await goto(page, "/dev/office");
    await sleep(2500);
    await page.getByRole("button", { name: /^وكيل أ/ }).first().click();
    await sleep(1200);
    await shot(page, 5, "desk-sheet", scheme, "ورقة المكتب لبوت: اختار شخصية وحط شعار (a bot's desk sheet with the two buttons)");
    await page.getByText("اختار شخصية", { exact: true }).first().click();
    await sleep(2500);
    checks[`charPickerImages-${scheme}`] = await page.evaluate(() => {
      const list = Array.from(document.querySelectorAll<HTMLImageElement>('[role="dialog"] img'));
      return { total: list.length, loaded: list.filter((i) => i.complete && i.naturalWidth > 0).length };
    });
    await shot(page, 5, "char-picker", scheme, "شبكة الشخصيات الجاهزة + صورة من عندك (the character grid + upload)");
    await page.keyboard.press("Escape");
    await sleep(800);
    if (!(await page.getByRole("button", { name: /^حط شعار/ }).count())) {
      await page.getByRole("button", { name: /^وكيل أ/ }).first().click();
      await sleep(1200);
    }
    const logo = page.getByRole("button", { name: /^حط شعار/ }).first();
    if (await logo.count()) {
      await logo.click();
      await sleep(1800);
    await shot(page, 5, "logo-sheet", scheme, "ورقة حط شعار للبوت: صورة من عندك واحفظ (the logo sheet of a bot)");
    } else {
      checks[`logoSheet-${scheme}`] = "button not found";
    }
  } finally {
    await browser.close();
  }
}

/** ── W6 · the flat fallback: a browser with WebGL OFF must show `[data-world="flat"]`, never a blank. */
async function fallbackBlock(scheme: Scheme) {
  const browser = await chromium.launch({ args: NO_WEBGL_ARGS });
  const ctx = await newContext(browser, scheme);
  try {
    const page = await open(ctx, `flat-${scheme}`);
    await goto(page, "/tasks");
    await page.locator('[data-tour="world"]').first().waitFor({ timeout: 60_000 });
    await toWorld(page);
    const flat = await page.waitForSelector('[data-world="flat"]', { timeout: 30_000 }).then(() => true).catch(() => false);
    const webgl = await page.evaluate(() => {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    });
    checks[`fallback-${scheme}`] = { expected: "flat", flatShown: flat, webglAvailableInThisBrowser: webgl, canvas3dPresent: (await page.locator('[data-world="3d"] canvas').count()) > 0 };
    console.log(`[${scheme}] W6 fallback: flat=${flat} webgl=${webgl}`);
    await sleep(1500);
    await shot(page, 6, "flat-fallback", scheme, "من غير WebGL: الخريطة المسطّحة بدل الثلاثية (the flat 2D map when WebGL is off)");
    await page.evaluate(`window.scrollBy(0, 640)`);
    await sleep(500);
    await shot(page, 6, "flat-fallback-rooms", scheme, "الخريطة المسطّحة: الغرف وتحتها سطر الشكر (the flat map's rooms and the credits)");
  } finally {
    await browser.close();
  }
}

/** Every file of ASSETS answers 200 on the site. */
async function assetsAnswer() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  try {
    const bad: string[] = [];
    const urls = [...Object.values(ASSETS.models), ...Object.values(ASSETS.chars)];
    for (const u of urls) {
      const r = await ctx.request.get(BASE + u);
      if (r.status() !== 200) bad.push(`${u} → ${r.status()}`);
    }
    checks.assets = { checked: urls.length, models: Object.keys(ASSETS.models).length, chars: Object.keys(ASSETS.chars).length, failed: bad };
    console.log(`assets: ${urls.length - bad.length}/${urls.length} answer 200`);
  } finally {
    await browser.close();
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  console.log(`base ${BASE} → ${OUT}`);
  await assetsAnswer();
  for (const s of SCHEMES) await webglBlocks(s);
  for (const s of SCHEMES) await fallbackBlock(s);
  const matched = SCHEMES.every((s) => (checks[`world3d-${s}`] as { gotCanvas: boolean }).gotCanvas && (checks[`fallback-${s}`] as { flatShown: boolean }).flatShown);
  const report = {
    base: BASE,
    viewport: VIEW,
    deviceScaleFactor: 2,
    renderer: "chromium + SwiftShader (software): the frame rate is a record, not a phone's",
    modeMatched: matched,
    consoleErrors,
    noDbErrors,
    consoleErrorCount: consoleErrors.length,
    fps,
    checks,
    shots,
  };
  writeFileSync(path.join(OUT, "shots.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(`\n${shots.length} shots · console errors: ${consoleErrors.length} · mode matched: ${matched} · fps: ${JSON.stringify(fps)}`);
  for (const e of consoleErrors) console.log(`  ! ${e.where}: ${e.text}`);
  if (!matched || consoleErrors.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
