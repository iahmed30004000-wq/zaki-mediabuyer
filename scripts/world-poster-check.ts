/**
 * WORLD · S3 — «the office shows a light picture at once, the 3D map comes in after»: the measurement that proves it, on a slow-phone emulation.
 *
 *   MB_SESSION=<the value of the mb_session cookie> npx tsx scripts/world-poster-check.ts <base-url> [--runs=3] [--theme=zaki|zaki-dark] [--shots=<dir>] [--no-throttle] [--path=/office] [--sw] [--marks]
 *
 * It opens a RUNNING site (best: a production build — `next build && next start` — against a throwaway Postgres, signed in by the real login; a dev server with MOCK_MODE=1 AUTH_REQUIRED=0 also works, then leave MB_SESSION out and read the numbers as slower)
 * in Playwright chromium with WebGL (SwiftShader) as a slow phone: 390 × 844 @2, the network at 1.6 Mbps down / 150 ms round trip (CDP `Network.emulateNetworkConditions`) and the CPU four times slower (`Emulation.setCPUThrottlingRate`), a fresh browser per run (cold cache, as a first visit).
 * Per run it writes down, from the start of the navigation:
 *   · fcp          — first contentful paint
 *   · poster       — when the LCP entry is the picture of the empty office (the time the picture was painted); null when the page has no picture (the build before S3)
 *   · lcp          — the last largest-contentful-paint entry before the 3D canvas came in
 *   · firstFrame   — the 3D canvas went into the map box (the host draws its first frame in the same turn)
 *   · fadeStart    — the map was committed and the picture began to fade (`world:poster-fading`, the world's own note)
 *   · posterGone   — the picture was removed from the page (after its cross-fade)
 *   · fullCast     — `data-world-chars` says every character is in
 *   · layoutShift  — the sum of the layout shifts (CLS) of the page up to the full cast
 * and prints the median of the runs. `--shots=<dir>` also takes two pictures in an extra run (what the visitor sees at 1.8 s, and the 3D at the end). The HTML of the first answer is checked for the picture too (it must be there before any script runs).
 * Exit code 1 when the page has the picture but it is late (≥ 3 s on the emulation), never goes, or the first frame never comes.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

interface CDP {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
}
interface Page {
  addInitScript(script: string): Promise<void>;
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  evaluate<T = unknown>(fn: string): Promise<T>;
  waitForFunction(fn: string, arg?: unknown, o?: { timeout?: number; polling?: number | "raf" }): Promise<unknown>;
  screenshot(o: { path: string }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
}
interface Ctx {
  newPage(): Promise<Page>;
  newCDPSession(page: Page): Promise<CDP>;
  addCookies(c: { name: string; value: string; url: string }[]): Promise<void>;
  request: { get(url: string): Promise<{ status(): number; text(): Promise<string> }> };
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
const flags = args.filter((a) => a.startsWith("--"));
const baseArg = args.find((a) => !a.startsWith("--"));
if (!baseArg) {
  console.error("usage: MB_SESSION=<cookie> npx tsx scripts/world-poster-check.ts <base-url> [--runs=3] [--theme=zaki|zaki-dark] [--shots=<dir>] [--no-throttle] [--path=/office] [--sw] [--marks]");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const flag = (name: string): string | undefined => flags.find((f) => f.startsWith(`--${name}=`))?.split("=")[1];
const RUNS = Number(flag("runs") ?? 3);
const THEME = flag("theme") ?? "zaki";
const SHOTS = flag("shots");
const PATH = flag("path") ?? "/office";
const THROTTLE = !flags.includes("--no-throttle");
const MARKS = flags.includes("--marks");
/** The service worker of the site answers the built files itself, and the emulated network does not reach it: with it on, the files of the page come for free after the first seconds (the real phone pays for them). Blocked by default; `--sw` lets it run (the QA audit's setting). */
const SERVICE_WORKERS = flags.includes("--sw") ? "allow" : "block";
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const MAX_POSTER_MS = 3000;

/** Runs in the page from the first byte. */
const WATCH = `(() => {
  const w = { fcp: null, lcp: [], canvas: null, posterGone: null, hintGone: null, full: null, chars: null, cls: 0, sawPoster: false };
  window.__w = w;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") w.fcp = e.startTime; }).observe({ type: "paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.lcp.push({ t: e.startTime, poster: !!(e.element && e.element.hasAttribute && e.element.hasAttribute("data-world-poster")), tag: e.element ? e.element.tagName : null }); }).observe({ type: "largest-contentful-paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput && w.full === null) w.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); } catch {}
  const look = () => {
    const now = performance.now();
    const box = document.querySelector('[data-world="3d"]');
    const poster = document.querySelector("[data-world-poster]");
    if (poster) w.sawPoster = true;
    if (w.sawPoster && !poster && w.posterGone === null) w.posterGone = now;
    if (box) {
      if (w.canvas === null && box.querySelector("canvas")) w.canvas = now;
      if (w.hintGone === null && w.canvas !== null && !box.querySelector("p")) w.hintGone = now;
      const c = box.getAttribute("data-world-chars");
      if (c) { w.chars = c; const [r, n] = c.split("/").map(Number); if (w.full === null && n > 0 && r === n) w.full = now; }
    }
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-world-chars", "data-world-poster"] });
  setInterval(look, 50);
})();`;

interface Raw {
  fcp: number | null;
  lcp: { t: number; poster: boolean; tag: string | null }[];
  canvas: number | null;
  posterGone: number | null;
  hintGone: number | null;
  full: number | null;
  chars: string | null;
  cls: number;
  sawPoster: boolean;
}
interface Row {
  fcp: number | null;
  poster: number | null;
  lcp: number | null;
  firstFrame: number | null;
  /** the 3D map was committed and the picture began to fade (the note `world:poster-fading`) */
  fadeStart: number | null;
  posterGone: number | null;
  fullCast: number | null;
  layoutShift: number;
  chars: string | null;
  /** the `world:…` notes of the world on the page's timeline (ms from the start of the navigation) */
  marks: Record<string, number>;
}

const cookies = (): { name: string; value: string; url: string }[] => {
  const out = [{ name: "mb_theme", value: THEME, url: BASE }];
  if (process.env.MB_SESSION) out.push({ name: "mb_session", value: process.env.MB_SESSION, url: BASE });
  return out;
};

async function open(browser: Browser): Promise<{ ctx: Ctx; page: Page }> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: SERVICE_WORKERS,
    locale: "ar-JO",
    colorScheme: THEME === "zaki-dark" ? "dark" : "light",
    userAgent: "Mozilla/5.0 (Linux; Android 11; moto g power) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
  });
  await ctx.addCookies(cookies());
  const page = await ctx.newPage();
  if (THROTTLE) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  await page.addInitScript(WATCH);
  return { ctx, page };
}

const round = (n: number | null): number | null => (n === null ? null : Math.round(n));

function summarise(w: Raw): Row {
  const posterEntry = w.lcp.find((e) => e.poster);
  const beforeFrame = w.lcp.filter((e) => w.canvas === null || e.t <= w.canvas);
  return {
    fcp: round(w.fcp),
    poster: round(posterEntry ? posterEntry.t : null),
    lcp: round(beforeFrame.length ? beforeFrame[beforeFrame.length - 1]!.t : null),
    firstFrame: round(w.canvas),
    fadeStart: null,
    posterGone: round(w.posterGone),
    fullCast: round(w.full),
    layoutShift: Math.round(w.cls * 1000) / 1000,
    chars: w.chars,
    marks: {},
  };
}

async function measure(browser: Browser, shots?: string): Promise<Row> {
  const { ctx, page } = await open(browser);
  try {
    await page.goto(`${BASE}${PATH}`, { waitUntil: "commit", timeout: 120_000 });
    if (shots) {
      mkdirSync(shots, { recursive: true });
      // what the visitor sees at 1.8 s (the picture, once the site has it; with no picture, the empty box)
      await page.waitForFunction(`performance.now() >= 1800`, undefined, { timeout: 60_000, polling: 50 }).catch(() => undefined);
      await page.screenshot({ path: path.join(shots, `at-1.8s-${THEME === "zaki-dark" ? "dark" : "light"}.png`) });
    }
    await page.waitForFunction(`window.__w.full !== null || performance.now() > 60000`, undefined, { timeout: 90_000, polling: 100 }).catch(() => undefined);
    await page.waitForTimeout(1200);
    if (shots) {
      // the map wholly inside the window (a software-GL canvas that is cut by the bottom of the window is not read back whole by the screenshot: its top shows blank)
      await page.evaluate(`(() => { const b = document.querySelector('[data-world="3d"]'); if (b) window.scrollTo(0, window.scrollY + b.getBoundingClientRect().top - 70); })()`);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(shots, `at-end-${THEME === "zaki-dark" ? "dark" : "light"}.png`) });
    }
    const row = summarise(await page.evaluate<Raw>("window.__w"));
    const notes = await page.evaluate<[string, number][]>(`performance.getEntriesByType("mark").filter((m) => m.name.startsWith("world:")).map((m) => [m.name, m.startTime])`);
    for (const [k, v] of notes) row.marks[k] = Math.round(v);
    row.fadeStart = row.marks["world:poster-fading"] ?? null;
    return row;
  } finally {
    await ctx.close();
  }
}

const median = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => x !== null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)]! : null;
};
const ms = (n: number | null): string => (n === null ? "—" : `${n} ms`);

async function main(): Promise<void> {
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  const fails: string[] = [];
  try {
    // the HTML of the first answer: the picture must be in it, before any script
    const probe = await browser.newContext({});
    await probe.addCookies(cookies());
    const html = await (await probe.request.get(`${BASE}${PATH}`)).text();
    await probe.close();
    const inHtml = /data-world-poster/.test(html) && /poster-(light|dark)\.webp/.test(html);
    const preloaded = /rel="preload"[^>]*poster-(light|dark)\.webp|poster-(light|dark)\.webp[^>]*rel="preload"/.test(html);
    console.log(`site ${BASE}${PATH} · theme ${THEME} · ${THROTTLE ? "slow phone: 390×844 @2, 1.6 Mbps / 150 ms, CPU ×4" : "NOT throttled"} · service worker ${SERVICE_WORKERS} · runs ${RUNS}`);
    console.log(`first HTML: picture ${inHtml ? "IN IT" : "not in it"} · preload link ${preloaded ? "yes" : "no"}`);
    if (SHOTS) await measure(browser, SHOTS);
    const rows: Row[] = [];
    for (let i = 0; i < RUNS; i++) {
      const r = await measure(browser);
      rows.push(r);
      console.log(`  run ${i + 1}: fcp ${ms(r.fcp)} · poster ${ms(r.poster)} · lcp ${ms(r.lcp)} · first frame ${ms(r.firstFrame)} · fade starts ${ms(r.fadeStart)} · poster gone ${ms(r.posterGone)} · full cast ${ms(r.fullCast)} (${r.chars ?? "—"}) · CLS ${r.layoutShift}`);
    }
    const m = (k: keyof Row) => median(rows.map((r) => r[k] as number | null));
    console.log(`  MEDIAN: fcp ${ms(m("fcp"))} · poster ${ms(m("poster"))} · lcp ${ms(m("lcp"))} · first frame ${ms(m("firstFrame"))} · fade starts ${ms(m("fadeStart"))} · poster gone ${ms(m("posterGone"))} · full cast ${ms(m("fullCast"))} · CLS ${m("layoutShift")}`);
    if (MARKS) {
      const names = [...new Set(rows.flatMap((r) => Object.keys(r.marks)))];
      const order = rows[0] ? Object.entries(rows[0].marks).sort((a, b) => a[1] - b[1]).map(([k]) => k) : names;
      console.log("  the world's own notes (median ms from the navigation; the step is the gap after the one before):");
      let prev = 0;
      for (const k of order) {
        const v = median(rows.map((r) => r.marks[k] ?? null));
        console.log(`    ${k.padEnd(34)} ${String(v ?? "—").padStart(6)}  (+${v === null ? "—" : v - prev})`);
        if (v !== null) prev = v;
      }
    }
    if (inHtml) {
      if (m("poster") === null) fails.push("the picture is in the HTML but was never painted as the LCP");
      else if ((m("poster") as number) >= MAX_POSTER_MS) fails.push(`the picture was painted at ${m("poster")} ms (≥ ${MAX_POSTER_MS})`);
      if (m("posterGone") === null) fails.push("the picture never went after the first frame");
    }
    if (m("firstFrame") === null) fails.push("the 3D world never drew its first frame");
  } finally {
    await browser.close();
  }
  if (fails.length) {
    console.error("FAIL:\n - " + fails.join("\n - "));
    process.exit(1);
  }
  console.log("OK");
}
void main();
