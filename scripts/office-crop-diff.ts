/**
 * T2c — «does the office look the same?»: the office's map as two running sites draw it (before and after a change), pixel for pixel.
 *
 *   MB_EMAIL=… MB_PASSWORD=… npx tsx scripts/office-crop-diff.ts <url-before> <url-after> <out-dir> [--theme=zaki|zaki-dark] [--threshold=10]
 *
 * Both sites are production builds on the same throwaway database (so the same desks and rooms). Each one is opened as a phone (390 × 844 @2, motion reduced, no throttling, SwiftShader WebGL), the page waits until the whole cast is in (`data-world-chars`) and a little more, the
 * drawing loop is stopped (`requestAnimationFrame` replaced) so the picture holds still, and the box of the map is photographed. Three comparisons are written: **before ↔ after**, and as the NOISE FLOOR **before ↔ before** and **after ↔ after** (two loads of the same
 * build, the second stopped 0.37 s later: the people breathe at another moment of their loop, the clock moves). A pixel differs when any channel is more than `--threshold` (of 255) apart. Writes `<out-dir>/{before,after,before2,after2}-<theme>.png`, `…-diff-<theme>.png` and `crop-diff-<theme>.json`; prints the shares.
 * It also counts the difference OUTSIDE the places where the people move between two moments of their loop (the two noise masks, grown 12 px): that is the static scene — the number that must be ≈ 0. Exit 1 when that is above 0.1 %.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

interface Page {
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  waitForFunction(fn: string, arg?: unknown, o?: { timeout?: number; polling?: number }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T = unknown>(fn: string): Promise<T>;
  emulateMedia(o: Record<string, string>): Promise<void>;
  locator(sel: string): { screenshot(o?: Record<string, unknown>): Promise<Buffer>; scrollIntoViewIfNeeded(): Promise<void> };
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
function loadModule<T>(name: string): T {
  const req = createRequire(import.meta.url);
  try {
    return req(name);
  } catch {
    const root = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
    return req(path.join(root, name));
  }
}
const { chromium } = loadModule<{ chromium: { launch(o?: { args?: string[] }): Promise<Browser> } }>("playwright");
type Sharp = (b: Buffer, o?: Record<string, unknown>) => { raw(): { toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number; channels: number } }> }; png(): { toBuffer(): Promise<Buffer> } };
const sharp = loadModule<Sharp>("sharp");

const args = process.argv.slice(2);
const flag = (n: string): string | undefined => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const [A_ARG, B_ARG, OUT_ARG] = args.filter((a) => !a.startsWith("--"));
if (!A_ARG || !B_ARG || !OUT_ARG) {
  console.error("usage: MB_EMAIL=… MB_PASSWORD=… npx tsx scripts/office-crop-diff.ts <url-before> <url-after> <out-dir> [--theme=zaki|zaki-dark] [--threshold=10]");
  process.exit(2);
}
const [BEFORE, AFTER, OUT]: [string, string, string] = [A_ARG.replace(/\/$/, ""), B_ARG.replace(/\/$/, ""), OUT_ARG];
const THEME = flag("theme") ?? "zaki";
const THRESHOLD = Number(flag("threshold") ?? 10);

async function login(base: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: process.env.MB_EMAIL, password: process.env.MB_PASSWORD }) });
  if (!r.ok) throw new Error(`login ${base}: ${r.status}`);
  const c = r.headers.getSetCookie().find((x) => x.startsWith("mb_session="));
  if (!c) throw new Error("no session cookie");
  return c.split(";")[0]!.slice("mb_session=".length);
}

async function shot(browser: Browser, base: string, extraMs = 0): Promise<Buffer> {
  const session = await login(base);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", locale: "ar-JO", colorScheme: THEME === "zaki-dark" ? "dark" : "light" });
  try {
    await ctx.addCookies([
      { name: "mb_session", value: session, url: base },
      { name: "mb_theme", value: THEME, url: base },
    ]);
    const page = await ctx.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${base}/office`, { waitUntil: "load", timeout: 120_000 });
    await page.waitForFunction(`(() => { const b = document.querySelector('[data-world="3d"]'); const c = (b && b.getAttribute("data-world-chars")) || ""; const p = c.split("/").map(Number); return p[1] > 0 && p[0] === p[1] && !document.querySelector("[data-world-poster]"); })()`, undefined, { timeout: 120_000, polling: 250 });
    await page.waitForTimeout(2500 + extraMs);
    // hold the picture still: the loop asks for its next frame through this
    await page.evaluate(`window.requestAnimationFrame = () => 0`);
    await page.waitForTimeout(300);
    const box = page.locator('[data-world="3d"]');
    await box.scrollIntoViewIfNeeded();
    return await box.screenshot({ type: "png" });
  } finally {
    await ctx.close();
  }
}

/** where two pictures differ (a boolean per pixel) and the size */
async function diffMask(a: Buffer, b: Buffer): Promise<{ bad: Uint8Array; width: number; height: number; data: Buffer; channels: number }> {
  const ra = await sharp(a).raw().toBuffer({ resolveWithObject: true });
  const rb = await sharp(b).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = ra.info;
  if (rb.info.width !== width || rb.info.height !== height) throw new Error(`the two pictures differ in size: ${width}×${height} / ${rb.info.width}×${rb.info.height}`);
  const bad = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((ra.data[i * channels + c] as number) - (rb.data[i * channels + c] as number)));
    if (d > THRESHOLD) bad[i] = 1;
  }
  return { bad, width, height, data: ra.data, channels };
}

/** the mask grown by `r` pixels each way (the outline of a person moves a little between two moments of his loop) */
function grow(m: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const tmp = new Uint8Array(m.length);
  const out = new Uint8Array(m.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (m[y * width + x]) for (let k = -r; k <= r; k++) if (x + k >= 0 && x + k < width) tmp[y * width + x + k] = 1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (tmp[y * width + x]) for (let k = -r; k <= r; k++) if (y + k >= 0 && y + k < height) out[(y + k) * width + x] = 1;
  return out;
}

async function compare(a: Buffer, b: Buffer, outPng: string): Promise<number> {
  const ra = await sharp(a).raw().toBuffer({ resolveWithObject: true });
  const rb = await sharp(b).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = ra.info;
  if (rb.info.width !== width || rb.info.height !== height) throw new Error(`the two pictures differ in size: ${width}×${height} / ${rb.info.width}×${rb.info.height}`);
  const diff = Buffer.alloc(width * height * 3);
  let bad = 0;
  for (let i = 0; i < width * height; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((ra.data[i * channels + c] as number) - (rb.data[i * channels + c] as number)));
    if (d > THRESHOLD) {
      bad++;
      diff[i * 3] = 255;
    } else diff[i * 3] = diff[i * 3 + 1] = diff[i * 3 + 2] = (ra.data[i * channels] as number) >> 1;
  }
  writeFileSync(outPng, await sharp(diff, { raw: { width, height, channels: 3 } }).png().toBuffer());
  return (bad / (width * height)) * 100;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    const pics: Record<string, Buffer> = {};
    // the second load of each build is stopped a little later (0.37 s): the people are then at another moment of their idle loop, which is all the noise there is between two loads of the same build
    for (const [name, base, extra] of [
      ["before", BEFORE, 0],
      ["after", AFTER, 0],
      ["before2", BEFORE, 370],
      ["after2", AFTER, 370],
    ] as const) {
      pics[name] = await shot(browser, base, extra);
      writeFileSync(path.join(OUT, `${name}-${THEME}.png`), pics[name]!);
    }
    const r = {
      theme: THEME,
      threshold: THRESHOLD,
      beforeVsAfter: Math.round((await compare(pics.before!, pics.after!, path.join(OUT, `diff-${THEME}.png`))) * 1000) / 1000,
      noiseBefore: Math.round((await compare(pics.before!, pics.before2!, path.join(OUT, `noise-before-${THEME}.png`))) * 1000) / 1000,
      noiseAfter: Math.round((await compare(pics.after!, pics.after2!, path.join(OUT, `noise-after-${THEME}.png`))) * 1000) / 1000,
    };
    writeFileSync(path.join(OUT, `crop-diff-${THEME}.json`), JSON.stringify(r, null, 2));
    console.log(`office map, ${THEME}: before ↔ after ${r.beforeVsAfter} % · noise floor: before ↔ before ${r.noiseBefore} %, after ↔ after ${r.noiseAfter} % (a pixel differs above ${THRESHOLD}/255)`);
    // the static scene: before ↔ after outside the places where the people move between two moments of their loop (the union of the two noise masks, grown by 12 px)
    const ba = await diffMask(pics.before!, pics.after!);
    const nb = await diffMask(pics.before!, pics.before2!);
    const na = await diffMask(pics.after!, pics.after2!);
    const people = new Uint8Array(ba.bad.length);
    for (let i = 0; i < people.length; i++) people[i] = nb.bad[i] || na.bad[i] ? 1 : 0;
    const area = grow(people, ba.width, ba.height, 12);
    let outside = 0;
    let masked = 0;
    for (let i = 0; i < area.length; i++) {
      if (area[i]) masked++;
      else if (ba.bad[i]) outside++;
    }
    const out = { ...r, maskedPct: Math.round((masked / area.length) * 1000) / 10, beforeVsAfterOutsidePeople: Math.round(((outside / area.length) * 100) * 1000) / 1000 };
    writeFileSync(path.join(OUT, `crop-diff-${THEME}.json`), JSON.stringify(out, null, 2));
    console.log(`  outside the people's own moving places (${out.maskedPct} % of the box): before ↔ after ${out.beforeVsAfterOutsidePeople} %`);
    const floor = Math.max(r.noiseBefore, r.noiseAfter);
    if (out.beforeVsAfterOutsidePeople > 0.1 || (r.beforeVsAfter > 0.5 && r.beforeVsAfter > 2 * floor && out.beforeVsAfterOutsidePeople > 0.02)) process.exit(1);
  } finally {
    await browser.close();
  }
}
void main();
