/**
 * S4 — «how long does a page take to become usable on a slow phone»: the repeatable measurement for the four tabs.
 *
 *   MB_EMAIL=… MB_PASSWORD=… npx tsx scripts/page-load-check.ts <base-url> <out-dir> [--runs=3] [--paths=/office,/tasks,/rules,/dashboard] [--timeline] [--theme=zaki|zaki-dark] [--sw] [--no-throttle] [--label=baseline]
 *   MB_SESSION=<value of the mb_session cookie> npx tsx scripts/page-load-check.ts <base-url> <out-dir>      (instead of a login)
 *
 * It opens a RUNNING site (best: a production build — `next build && next start` — against a throwaway Postgres 16 in a temp folder with the first owner made by the real login; never AUTH_REQUIRED=0 on a production build)
 * in Playwright chromium as a slow phone: 390 × 844 @2, the network at 1.6 Mbps down / 150 ms round trip (CDP `Network.emulateNetworkConditions`), the CPU four times slower (`Emulation.setCPUThrottlingRate`), a fresh browser context
 * per run (cold cache, a first visit), the service worker BLOCKED (it answers the built files itself and the network emulation does not reach it; `--sw` lets it run). WebGL is SwiftShader (software), as in the QA audit.
 * For each address and run it writes down (ms from the start of the navigation unless said):
 *   · fcp, lcp (+ the element: tag and what it is), cls
 *   · js          — scripts transferred (compressed bytes, count of files) up to the page being alive (`hydrated`), and in all until the end of the run
 *   · fonts       — font files downloaded (count, bytes, and their names)
 *   · html        — the document's transferred bytes
 *   · busy        — the main thread's long tasks (> 50 ms) added up from the start up to hydrated (how long it was too busy to answer), and tbt = the part of them above 50 ms between the first paint and hydrated
 *   · hydrated    — the bottom bar's «＋» button got its React props (it can answer a click)
 *   · interactive — the first successful click response: the page itself clicks that «＋» the moment it is hydrated and the time is when its sheet (`[role=dialog]`) is in the page. `clickToSheet` = how long that took after the click
 *   · errors      — what the page threw or logged as an error during the run (printed under the run; none expected)
 *   · /office only: poster (the light picture painted), firstFrame (the 3D canvas is in the map box), fullCast (`data-world-chars` says all are in)
 *   · /office only (T2): castLog (the `data-world-chars` count over time: [ms, ready] each time it changed), before3d (the transferred bytes that had ARRIVED when the first 3D frame was drawn, by type), requests (every request with its start/end/KB, in the JSON only),
 *     longAfter (the long tasks between the first 3D frame and the full cast: count, the longest, the sum)
 * and prints the median of the runs, as JSON (`<out-dir>/page-load-<label>.json`) and as a markdown table (`<out-dir>/page-load-<label>.md`).
 * Exit code 1 when a page never became interactive (or the office never drew its first frame).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

interface CDP {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  on(event: string, cb: (p: Record<string, unknown>) => void): void;
}
interface Page {
  addInitScript(script: string): Promise<void>;
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  evaluate<T = unknown>(fn: string): Promise<T>;
  waitForFunction(fn: string, arg?: unknown, o?: { timeout?: number; polling?: number | "raf" }): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  on(event: "pageerror", cb: (e: Error) => void): void;
  on(event: "console", cb: (m: { type(): string; text(): string }) => void): void;
}
interface Ctx {
  newPage(): Promise<Page>;
  newCDPSession(page: Page): Promise<CDP>;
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
const flags = args.filter((a) => a.startsWith("--"));
const positional = args.filter((a) => !a.startsWith("--"));
const baseArg = positional[0];
const outArg = positional[1];
if (!baseArg || !outArg) {
  console.error("usage: MB_EMAIL=… MB_PASSWORD=… (or MB_SESSION=…) npx tsx scripts/page-load-check.ts <base-url> <out-dir> [--runs=3] [--paths=/office,/tasks,/rules,/dashboard] [--timeline] [--theme=zaki|zaki-dark] [--sw] [--no-throttle] [--label=baseline]");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const OUT = outArg;
const flag = (name: string): string | undefined => flags.find((f) => f.startsWith(`--${name}=`))?.split("=")[1];
const RUNS = Number(flag("runs") ?? 3);
const THEME = flag("theme") ?? "zaki";
const LABEL = flag("label") ?? "run";
const THROTTLE = !flags.includes("--no-throttle");
const SERVICE_WORKERS = flags.includes("--sw") ? "allow" : "block";
const PATHS = (flag("paths") ?? "/office,/tasks,/rules,/dashboard").split(",").concat(flags.includes("--timeline") ? ["/tasks?v=timeline"] : []);
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const LONG = 50;

/** Runs in the page from the first byte: the paints, the long tasks, the moment the bottom bar can answer, the «＋» click and its sheet, and (office) the map. */
const WATCH = `(() => {
  const w = { fcp: null, lcp: null, cls: 0, long: [], hydrated: null, clickAt: null, taps: 0, sheet: null, canvas: null, poster: null, full: null, chars: null, htmlChars: 0, castLog: [], canvasObs: null };
  window.__w = w;
  const desc = (e) => { if (!e) return null; const t = e.tagName.toLowerCase(); const src = e.currentSrc || e.getAttribute("src") || ""; const cls = (e.getAttribute("class") || "").split(" ")[0]; const txt = (e.textContent || "").trim().slice(0, 24); return t + (src ? "[" + src.split("/").pop().split("?")[0] + "]" : "") + (cls ? "." + cls : "") + (!src && txt ? " «" + txt + "»" : ""); };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") w.fcp = e.startTime; }).observe({ type: "paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { w.lcp = { t: e.startTime, el: desc(e.element), poster: !!(e.element && e.element.hasAttribute && e.element.hasAttribute("data-world-poster")) }; if (w.poster === null && w.lcp.poster) w.poster = e.startTime; } }).observe({ type: "largest-contentful-paint", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) w.cls += e.value; }).observe({ type: "layout-shift", buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true }); } catch {}
  // T2: the moment the canvas goes into the map box, seen by a mutation observer (it runs when the task that added it ends: the 16 ms poll below can only see it after a long task that follows, so it reads late by that much)
  try { new MutationObserver(() => { if (w.canvasObs === null && document.querySelector('[data-world="3d"] canvas')) w.canvasObs = performance.now(); }).observe(document, { childList: true, subtree: true }); } catch {}
  let lastTap = -1e9;
  const tick = () => {
    const now = performance.now();
    if (w.sheet === null && document.querySelector('[role="dialog"]')) w.sheet = now;
    const add = document.querySelector("nav#nav .nv.add");
    if (add && w.hydrated === null && Object.keys(add).some((k) => k.indexOf("__reactProps$") === 0)) {
      w.hydrated = now;
      w.htmlChars = document.documentElement.outerHTML.length;
    }
    // the tap, as a person taps: at once when the bar can answer, and again every 400 ms while nothing has opened (a tap that came too early is lost)
    if (w.hydrated !== null && w.sheet === null && w.taps < 12 && now - lastTap > 400) { lastTap = now; w.taps++; w.clickAt = performance.now(); add.click(); }
    const box = document.querySelector('[data-world="3d"]');
    if (box) {
      if (w.canvas === null && box.querySelector("canvas")) w.canvas = now;
      const c = box.getAttribute("data-world-chars");
      if (c) { if (c !== w.chars) w.castLog.push([Math.round(now), c]); w.chars = c; const p = c.split("/").map(Number); if (w.full === null && p[1] > 0 && p[0] === p[1]) w.full = now; }
    }
  };
  setInterval(tick, 16);
})();`;

interface Raw {
  fcp: number | null;
  lcp: { t: number; el: string | null; poster: boolean } | null;
  cls: number;
  long: [number, number][];
  hydrated: number | null;
  clickAt: number | null;
  taps: number;
  sheet: number | null;
  canvas: number | null;
  poster: number | null;
  full: number | null;
  chars: string | null;
  htmlChars: number;
  castLog: [number, string][];
  canvasObs: number | null;
}
interface Res {
  url: string;
  type: string;
  start: number;
  end: number | null;
  bytes: number;
}
interface Row {
  fcp: number | null;
  lcp: number | null;
  lcpEl: string | null;
  cls: number;
  hydrated: number | null;
  interactive: number | null;
  clickToSheet: number | null;
  /** how many taps the «＋» needed before its sheet opened (1 = the first one answered) */
  taps: number;
  /** the long tasks added up from the start to hydrated, ms */
  busy: number | null;
  /** the part of them above 50 ms between the first paint and hydrated, ms */
  tbt: number | null;
  /** all the long tasks of the run, ms */
  busyAll: number;
  jsBytes: number | null;
  jsFiles: number | null;
  jsBytesAll: number;
  jsFilesAll: number;
  fontFiles: number;
  fontBytes: number;
  fonts: string[];
  htmlBytes: number;
  totalBytes: number;
  poster: number | null;
  firstFrame: number | null;
  /** T2: the same moment as `firstFrame`, seen by a mutation observer (the end of the task that added the canvas), not by the 16 ms poll */
  firstFrameObs: number | null;
  fullCast: number | null;
  chars: string | null;
  /** T2, /office only: the cast over time ([ms, "ready/total"] each time it changed) */
  castLog: [number, string][];
  /** T2, /office only: the map's own notes on the browser timeline (`world:…`, see marks.ts), ms from the navigation */
  marks: [string, number][];
  /** T2, /office only: transferred bytes that had arrived by the first 3D frame, by request type (KB, whole numbers of bytes here), and in all */
  before3d: Record<string, number> | null;
  /** T2, /office only: the long tasks between the first 3D frame and the full cast */
  longAfter: { count: number; max: number; total: number } | null;
  /** T2, /office only: every request (ms from the navigation, KB) */
  requests: { url: string; type: string; start: number; end: number | null; kb: number }[] | null;
  /** errors the page threw or logged during the run (the first ones, as text) */
  errors: string[];
}

const cookies = async (): Promise<{ name: string; value: string; url: string }[]> => {
  const out = [{ name: "mb_theme", value: THEME, url: BASE }];
  let session = process.env.MB_SESSION;
  if (!session && process.env.MB_EMAIL && process.env.MB_PASSWORD) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: process.env.MB_EMAIL, password: process.env.MB_PASSWORD }) });
    if (!r.ok) throw new Error(`login failed: ${r.status}`);
    const set = r.headers.getSetCookie().find((c) => c.startsWith("mb_session="));
    session = set?.split(";")[0]?.slice("mb_session=".length);
  }
  if (session) out.push({ name: "mb_session", value: session, url: BASE });
  else console.warn("no MB_SESSION / MB_EMAIL+MB_PASSWORD: the pages will answer as a signed-out visitor (the login page)");
  return out;
};

const round = (n: number | null): number | null => (n === null ? null : Math.round(n));
const kb = (b: number | null): string => (b === null ? "—" : (b / 1024).toFixed(0));
const ms = (n: number | null): string => (n === null ? "—" : String(n));

/** transferred bytes by request type (Script, Font, Image, Fetch, Document…) and the sum, of the requests given */
const bytesBy = (rs: Res[]): Record<string, number> => {
  const out: Record<string, number> = { total: 0 };
  for (const r of rs) {
    out[r.type] = (out[r.type] ?? 0) + r.bytes;
    out.total = (out.total ?? 0) + r.bytes;
  }
  return out;
};
/** the long tasks that started between two moments: how many, the longest, the sum (ms) */
const longBetween = (long: [number, number][], from: number, to: number): { count: number; max: number; total: number } => {
  const xs = long.filter(([s]) => s >= from && s <= to).map(([, d]) => d);
  return { count: xs.length, max: Math.round(Math.max(0, ...xs)), total: Math.round(xs.reduce((a, b) => a + b, 0)) };
};

async function measure(browser: Browser, url: string, jar: { name: string; value: string; url: string }[]): Promise<Row> {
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
  try {
    await ctx.addCookies(jar);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`.slice(0, 200)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`.slice(0, 200));
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Network.enable");
    if (THROTTLE) {
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    // the network, from the browser's own notes (CDP timestamps are seconds on one clock; the document's request is the start of the navigation)
    const res = new Map<string, Res>();
    let t0: number | null = null;
    cdp.on("Network.requestWillBeSent", (p) => {
      const id = p.requestId as string;
      const ts = p.timestamp as number;
      const rq = p.request as { url: string };
      if (t0 === null && p.type === "Document") t0 = ts;
      if (!res.has(id)) res.set(id, { url: rq.url, type: String(p.type ?? ""), start: ts, end: null, bytes: 0 });
    });
    cdp.on("Network.loadingFinished", (p) => {
      const r = res.get(p.requestId as string);
      if (r) {
        r.end = p.timestamp as number;
        r.bytes = Number(p.encodedDataLength ?? 0);
      }
    });
    await page.addInitScript(WATCH);
    await page.goto(url, { waitUntil: "commit", timeout: 120_000 });
    const isOffice = new URL(url, BASE).pathname === "/office";
    // until the page answered the click (its sheet is in), and — on the office — until the whole cast is in
    await page.waitForFunction(`window.__w.sheet !== null || performance.now() > 60000`, undefined, { timeout: 90_000, polling: 100 }).catch(() => undefined);
    if (isOffice) await page.waitForFunction(`window.__w.full !== null || performance.now() > 60000`, undefined, { timeout: 90_000, polling: 200 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const w = await page.evaluate<Raw>("window.__w");
    const marks = isOffice ? await page.evaluate<[string, number][]>(`performance.getEntriesByType("mark").filter((m) => m.name.indexOf("world:") === 0).map((m) => [m.name, Math.round(m.startTime)])`) : [];
    const origin = t0 ?? 0;
    const at = (r: Res): number => ((r.end ?? r.start) - origin) * 1000;
    const all = [...res.values()].filter((r) => r.end !== null);
    const scripts = all.filter((r) => r.type === "Script");
    const fonts = all.filter((r) => r.type === "Font");
    const doc = all.find((r) => r.type === "Document");
    const early = scripts.filter((r) => w.hydrated !== null && at(r) <= w.hydrated);
    const long = w.long.filter(([s]) => w.hydrated !== null && s <= w.hydrated);
    const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
    return {
      fcp: round(w.fcp),
      lcp: round(w.lcp ? w.lcp.t : null),
      lcpEl: w.lcp ? w.lcp.el : null,
      cls: Math.round(w.cls * 1000) / 1000,
      hydrated: round(w.hydrated),
      interactive: round(w.sheet),
      clickToSheet: w.sheet !== null && w.clickAt !== null ? round(w.sheet - w.clickAt) : null,
      taps: w.taps,
      busy: w.hydrated === null ? null : round(sum(long.map(([, d]) => d))),
      tbt: w.hydrated === null || w.fcp === null ? null : round(sum(long.filter(([s]) => s >= (w.fcp as number)).map(([, d]) => Math.max(0, d - LONG)))),
      busyAll: Math.round(sum(w.long.map(([, d]) => d))),
      jsBytes: w.hydrated === null ? null : sum(early.map((r) => r.bytes)),
      jsFiles: w.hydrated === null ? null : early.length,
      jsBytesAll: sum(scripts.map((r) => r.bytes)),
      jsFilesAll: scripts.length,
      fontFiles: fonts.length,
      fontBytes: sum(fonts.map((r) => r.bytes)),
      fonts: fonts.map((r) => `${r.url.split("/").pop()?.split("?")[0]} (${(r.bytes / 1024).toFixed(1)} KB)`),
      htmlBytes: doc?.bytes ?? 0,
      totalBytes: sum(all.map((r) => r.bytes)),
      poster: round(w.poster),
      firstFrame: round(w.canvas),
      firstFrameObs: round(w.canvasObs),
      fullCast: round(w.full),
      chars: w.chars,
      castLog: w.castLog,
      marks,
      before3d: isOffice && w.canvas !== null ? bytesBy(all.filter((r) => at(r) <= (w.canvas as number))) : null,
      longAfter: isOffice && w.canvas !== null ? longBetween(w.long, w.canvas, w.full ?? Infinity) : null,
      requests: isOffice ? [...res.values()].map((r) => ({ url: r.url.replace(BASE, "").slice(0, 120), type: r.type, start: Math.round((r.start - origin) * 1000), end: r.end === null ? null : Math.round(at(r)), kb: Math.round((r.bytes / 1024) * 10) / 10 })) : null,
      errors: errors.slice(0, 5),
    };
  } finally {
    await ctx.close();
  }
}

const median = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => x !== null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)]! : null;
};

type NumKey = { [K in keyof Row]: Row[K] extends number | null ? K : never }[keyof Row];
const NUM_KEYS: NumKey[] = ["fcp", "lcp", "cls", "hydrated", "interactive", "clickToSheet", "busy", "tbt", "busyAll", "jsBytes", "jsFiles", "jsBytesAll", "jsFilesAll", "fontFiles", "fontBytes", "htmlBytes", "totalBytes", "poster", "firstFrame", "firstFrameObs", "fullCast"];

async function main(): Promise<void> {
  const jar = await cookies();
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  const report: Record<string, { runs: Row[]; median: Record<string, number | null>; lcpEl: string | null; fonts: string[] }> = {};
  const fails: string[] = [];
  console.log(`site ${BASE} · theme ${THEME} · ${THROTTLE ? "slow phone: 390×844 @2, 1.6 Mbps / 150 ms, CPU ×4" : "NOT throttled"} · service worker ${SERVICE_WORKERS} · runs ${RUNS} · label ${LABEL}`);
  try {
    for (const p of PATHS) {
      const runs: Row[] = [];
      for (let i = 0; i < RUNS; i++) {
        const r = await measure(browser, `${BASE}${p}`, jar);
        runs.push(r);
        for (const e of r.errors) console.log(`    ! ${e}`);
        console.log(`  ${p} run ${i + 1}: fcp ${ms(r.fcp)} · lcp ${ms(r.lcp)} (${r.lcpEl ?? "—"}) · hydrated ${ms(r.hydrated)} · interactive ${ms(r.interactive)}${r.taps > 1 ? ` (${r.taps} taps)` : ""} · busy ${ms(r.busy)} · tbt ${ms(r.tbt)} · js ${kb(r.jsBytes)} KB/${r.jsFiles ?? "—"} (all ${kb(r.jsBytesAll)} KB/${r.jsFilesAll}) · fonts ${r.fontFiles}/${kb(r.fontBytes)} KB${p === "/office" ? ` · first frame ${ms(r.firstFrame)} · full cast ${ms(r.fullCast)} (${r.chars ?? "—"})` : ""}`);
      }
      const med: Record<string, number | null> = {};
      for (const k of NUM_KEYS) med[k] = median(runs.map((r) => r[k]));
      const mid = runs.filter((r) => r.lcp !== null).sort((a, b) => (a.lcp as number) - (b.lcp as number))[Math.floor(runs.length / 2)];
      report[p] = { runs, median: med, lcpEl: mid?.lcpEl ?? runs[0]?.lcpEl ?? null, fonts: runs[0]?.fonts ?? [] };
      if (med.interactive === null) fails.push(`${p}: never answered the «＋» click`);
      if (p === "/office" && med.firstFrame === null) fails.push("/office: the 3D world never drew its first frame");
    }
  } finally {
    await browser.close();
  }
  mkdirSync(OUT, { recursive: true });
  const meta = { label: LABEL, base: BASE, theme: THEME, throttled: THROTTLE, serviceWorker: SERVICE_WORKERS, runs: RUNS, at: new Date().toISOString() };
  writeFileSync(path.join(OUT, `page-load-${LABEL}.json`), JSON.stringify({ meta, report }, null, 2));
  const rows: [string, (m: Record<string, number | null>, p: string) => string][] = [
    ["FCP (ms)", (m) => ms(m.fcp ?? null)],
    ["LCP (ms)", (m) => ms(m.lcp ?? null)],
    ["hydrated — the bar answers (ms)", (m) => ms(m.hydrated ?? null)],
    ["interactive — first «＋» click answered (ms)", (m) => ms(m.interactive ?? null)],
    ["main thread busy until hydrated (ms)", (m) => ms(m.busy ?? null)],
    ["TBT-like: long tasks above 50 ms, FCP → hydrated (ms)", (m) => ms(m.tbt ?? null)],
    ["JS until hydrated (KB gz / files)", (m) => `${kb(m.jsBytes ?? null)} / ${m.jsFiles ?? "—"}`],
    ["JS in all (KB gz / files)", (m) => `${kb(m.jsBytesAll ?? null)} / ${m.jsFilesAll ?? "—"}`],
    ["fonts (files / KB)", (m) => `${m.fontFiles ?? "—"} / ${kb(m.fontBytes ?? null)}`],
    ["document (KB gz)", (m) => kb(m.htmlBytes ?? null)],
    ["all bytes (KB)", (m) => kb(m.totalBytes ?? null)],
    ["CLS", (m) => String(m.cls ?? "—")],
  ];
  const head = `| ${["metric", ...PATHS].join(" | ")} |\n|${["---", ...PATHS.map(() => "---")].join("|")}|`;
  const body = rows.map(([name, f]) => `| ${name} | ${PATHS.map((p) => f(report[p]!.median, p)).join(" | ")} |`);
  const office = report["/office"];
  let extra = office ? `\n/office: poster ${ms(office.median.poster ?? null)} ms · first 3D frame ${ms(office.median.firstFrame ?? null)} ms (seen by the observer: ${ms(office.median.firstFrameObs ?? null)} ms) · full cast ${ms(office.median.fullCast ?? null)} ms\n` : "";
  if (office) {
    // T2: what had arrived when the first frame was drawn (median of the runs, KB by request type), the long tasks after it, and the cast over time of the middle run
    const b = office.runs.map((r) => r.before3d).filter((x): x is Record<string, number> => !!x);
    const types = [...new Set(b.flatMap((x) => Object.keys(x)))].filter((t) => t !== "total");
    const med = (t: string): number | null => median(b.map((x) => x[t] ?? 0));
    extra += `bytes that had arrived at the first 3D frame (KB, median): ${["total", ...types].map((t) => `${t} ${kb(med(t))}`).join(" · ")}\n`;
    const la = office.runs.map((r) => r.longAfter).filter((x): x is { count: number; max: number; total: number } => !!x);
    if (la.length) extra += `long tasks from the first frame to the full cast (median): ${median(la.map((x) => x.count))} tasks · longest ${median(la.map((x) => x.max))} ms · sum ${median(la.map((x) => x.total))} ms\n`;
    const names = [...new Set(office.runs.flatMap((r) => r.marks.map(([n]) => n)))];
    if (names.length) {
      const at = (n: string): number | null => median(office.runs.map((r) => r.marks.find(([m]) => m === n)?.[1] ?? null));
      extra += `the map's notes (median, ms): ${names.map((n) => [n, at(n)] as const).sort((x, y) => (x[1] ?? 0) - (y[1] ?? 0)).map(([n, t]) => `${n.replace("world:", "")} ${ms(t)}`).join(" · ")}\n`;
    }
    const mid = [...office.runs].filter((r) => r.firstFrame !== null).sort((x, y) => (x.firstFrame as number) - (y.firstFrame as number))[Math.floor(office.runs.length / 2)];
    if (mid) extra += `cast over time (middle run, ms → ready/total): ${mid.castLog.map(([t, c]) => `${t}→${c}`).join(" · ")}\n`;
  }
  const lcps = PATHS.map((p) => `- ${p}: LCP element ${report[p]!.lcpEl ?? "—"}`).join("\n");
  const md = `Slow phone (390×844 @2, 1.6 Mbps / 150 ms, CPU ×4, service worker ${SERVICE_WORKERS}), ${RUNS} runs, median, label \`${LABEL}\`, ${meta.at}\n\n${head}\n${body.join("\n")}\n${extra}\n${lcps}\n`;
  writeFileSync(path.join(OUT, `page-load-${LABEL}.md`), md);
  console.log("\n" + md);
  if (fails.length) {
    console.error("FAIL:\n - " + fails.join("\n - "));
    process.exit(1);
  }
  console.log("OK");
}
void main();
