/**
 * PARITY P1 — «the office never hangs»: opens /tasks on a phone-like browser and proves the 3D office draws its first frame without waiting for its models, and that one broken model file loses one character, never the world.
 *
 *   npx tsx scripts/world-hang-check.ts <base-url> [out-dir] [--phone] [--warm-js] [--max-first=<seconds>] [--runs=<n>]
 *
 * It opens a RUNNING site (a dev server with MOCK_MODE=1 AUTH_REQUIRED=0 is enough: it never signs in, never bypasses anything, never writes to the site). Two scenarios, each in a fresh browser (so nothing is cached):
 *   · normal  — every file answers: the first frame must come, then the whole cast, one character at a time.
 *   · blocked — `RobotExpressive.glb` is aborted (the network refuses it): the world must still show its first frame, the overlay «عم نجهّز المكتب…» must be GONE, no flat fallback, and every character that does not wear that file must be on screen.
 * `--phone` also emulates a mid-range Android on 4G through the DevTools protocol (1.6 Mbps down, 150 ms, CPU × 4). The numbers are printed and written to `<out-dir>/world-hang.json`. The renderer is software GL, so it says nothing about a phone's frame rate:
 * the numbers to read are the times from the world's start to its first canvas / its full cast. A build of the site before this change shows the overlay until every model is in (its first frame IS its full cast).
 * `--warm-js` (for a dev server): the site's own scripts (`/_next/**`) are fetched once before the measured load and answered from memory in it, so the numbers are the MODELS' and the world's, not the dev server's unminified bundles (a production build ships them about ten times smaller).
 * Exit code 1 when a gate fails. The site writes `data-world-chars="ready/total"` on the world's element; that is what «the cast is complete» reads.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

interface Page {
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<{ status(): number } | null>;
  addInitScript(script: string): Promise<void>;
  evaluate<T = unknown>(fn: string): Promise<T>;
  route(url: string, handler: (route: { abort(): Promise<void>; continue(): Promise<void>; fulfill(o: { status: number; headers: Record<string, string>; body: Buffer }): Promise<void>; request(): { url(): string; method(): string } }) => unknown): Promise<void>;
  on(ev: "response", cb: (r: { url(): string; status(): number; headers(): Record<string, string>; body(): Promise<Buffer> }) => void): void;
  screenshot(o: { path: string }): Promise<unknown>;
  on(ev: "console", cb: (m: { type(): string; text(): string }) => void): void;
  on(ev: "pageerror", cb: (e: Error) => void): void;
  request: { get(url: string): Promise<{ json(): Promise<unknown> }> };
}
interface Cdp {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
}
interface BrowserContext {
  newPage(): Promise<Page>;
  newCDPSession(p: Page): Promise<Cdp>;
}
interface Browser {
  newContext(o?: { viewport?: { width: number; height: number }; deviceScaleFactor?: number; locale?: string }): Promise<BrowserContext>;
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
const [baseArg, outArg] = args.filter((a) => !a.startsWith("--"));
if (!baseArg) {
  console.error("usage: npx tsx scripts/world-hang-check.ts <base-url> [out-dir] [--phone] [--warm-js] [--max-first=<seconds>] [--runs=<n>]");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const OUT = path.resolve(outArg ?? "scratch-world-hang");
const PHONE = flags.includes("--phone");
const WARM_JS = flags.includes("--warm-js");
const flag = (name: string, d: number) => Number(flags.find((f) => f.startsWith(`--${name}=`))?.split("=")[1] ?? d);
/** how long the first frame may take, from the world's start (s): software GL, a dev server and a throttled phone are all slower than a phone with a GPU */
const MAX_FIRST_S = flag("max-first", PHONE ? 15 : 8);
const RUNS = flag("runs", 1);
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const BLOCKED = "RobotExpressive.glb";

/** Runs in the page from the first byte: notes when the world's element appeared, when its canvas did, when the overlay went, and how many characters are in. */
const WATCH = `(() => {
  const t = { world: null, canvas: null, overlayGone: null, full: null, chars: null, overlayEver: false };
  window.__worldWatch = t;
  const OVERLAY = "عم نجهّز المكتب";
  setInterval(() => {
    const el = document.querySelector('[data-world="3d"]');
    const now = performance.now();
    if (!el) return;
    if (t.world === null) t.world = now;
    const over = (el.textContent || "").includes(OVERLAY);
    if (over) t.overlayEver = true;
    if (t.canvas === null && el.querySelector("canvas")) t.canvas = now;
    if (t.overlayGone === null && el.querySelector("canvas") && !over) t.overlayGone = now;
    const c = el.getAttribute("data-world-chars");
    if (c) {
      t.chars = c;
      const [r, n] = c.split("/").map(Number);
      if (t.full === null && n > 0 && r === n) t.full = now;
    }
  }, 25);
})();`;

interface Result {
  scenario: string;
  navToWorldMs: number | null;
  firstCanvasMs: number | null;
  overlayGoneMs: number | null;
  fullCastMs: number | null;
  chars: string | null;
  overlayEver: boolean;
  flat: boolean;
  canvas: boolean;
  errors: string[];
}

/** What the site's scripts answered in a warm-up load (`--warm-js`). */
const SCRIPTS = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
async function warmScripts(): Promise<void> {
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  try {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ar" })).newPage();
    const jobs: Promise<void>[] = [];
    page.on("response", (r) => {
      const u = r.url();
      if (!u.includes("/_next/") || r.status() !== 200) return;
      jobs.push(r.body().then((body) => void SCRIPTS.set(u, { status: 200, headers: { "content-type": r.headers()["content-type"] ?? "application/javascript" }, body }), () => undefined));
    });
    await page.goto(`${BASE}/tasks`, { waitUntil: "commit", timeout: 180_000 });
    await page.evaluate(`new Promise((res) => { const t0 = performance.now(); const id = setInterval(() => { if (document.querySelector('[data-world="3d"] canvas') || performance.now() - t0 > 40000) { clearInterval(id); res(null); } }, 200); })`);
    await page.evaluate(`new Promise((r) => setTimeout(r, 2000))`);
    await Promise.all(jobs);
  } finally {
    await browser.close();
  }
}

async function run(scenario: "normal" | "blocked", waitMs: number): Promise<Result> {
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "ar" });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200));
    });
    page.on("pageerror", (e: Error) => errors.push(`uncaught: ${e.message.slice(0, 200)}`));
    if (scenario === "blocked") await page.route(`**/world/models/${BLOCKED}`, (r) => r.abort());
    if (WARM_JS)
      await page.route("**/_next/**", (r) => {
        const hit = SCRIPTS.get(r.request().url());
        return hit && r.request().method() === "GET" ? r.fulfill(hit) : r.continue();
      });
    await page.addInitScript(WATCH);
    if (PHONE) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const t0 = Date.now();
    await page.goto(`${BASE}/tasks`, { waitUntil: "commit", timeout: 180_000 });
    const nav = Date.now();
    // wait for the cast (or the budget), then a little more so a late overlay would show
    await page.evaluate(`new Promise((res) => { const t0 = performance.now(); const id = setInterval(() => { const w = window.__worldWatch; if ((w && w.full !== null && w.overlayGone !== null) || performance.now() - t0 > ${waitMs}) { clearInterval(id); res(null); } }, 100); })`);
    const w = (await page.evaluate(`JSON.stringify(window.__worldWatch)`)) as string;
    const t = JSON.parse(w) as { world: number | null; canvas: number | null; overlayGone: number | null; full: number | null; chars: string | null; overlayEver: boolean };
    const flat = (await page.evaluate(`document.querySelectorAll('[data-world="flat"]').length`)) as number;
    const canvas = ((await page.evaluate(`document.querySelectorAll('[data-world="3d"] canvas').length`)) as number) > 0;
    mkdirSync(OUT, { recursive: true });
    await page.evaluate(`(() => { document.querySelector('[data-tour="world"]')?.scrollIntoView({ block: "start" }); window.scrollBy(0, -92); })()`);
    await page.evaluate(`new Promise((r) => setTimeout(r, 800))`);
    await page.screenshot({ path: path.join(OUT, `world-hang-${scenario}${PHONE ? "-phone" : ""}.png`) });
    void t0;
    void nav;
    const rel = (x: number | null) => (x === null || t.world === null ? null : Math.round(x - t.world));
    return { scenario, navToWorldMs: t.world === null ? null : Math.round(t.world), firstCanvasMs: rel(t.canvas), overlayGoneMs: rel(t.overlayGone), fullCastMs: rel(t.full), chars: t.chars, overlayEver: t.overlayEver, flat: flat > 0, canvas, errors };
  } finally {
    await browser.close();
  }
}

async function main() {
  // how many desks wear the blocked file (a desk with a picture of its own does not): the world is expected to show every OTHER one
  const probe = await chromium.launch();
  let bots = 0;
  let total = 0;
  try {
    const page = await (await probe.newContext()).newPage();
    const r = (await (await page.request.get(`${BASE}/api/world`)).json()) as { world?: { desks: { kind: string; avatarUrl: string | null }[] } };
    const desks = r.world?.desks ?? [];
    total = desks.length;
    bots = desks.filter((d) => d.kind === "agent" && !d.avatarUrl).length;
  } finally {
    await probe.close();
  }
  console.log(`site ${BASE} · ${total} desks, ${bots} wear ${BLOCKED} · ${PHONE ? "phone emulation (4G 1.6 Mbps/150 ms, CPU x4)" : "no throttling"} · first frame budget ${MAX_FIRST_S}s`);
  if (WARM_JS) {
    await warmScripts();
    console.log(`  warm-up: ${SCRIPTS.size} scripts kept in memory`);
  }
  const results: Result[] = [];
  const fails: string[] = [];
  const waitMs = (PHONE ? 60 : 30) * 1000;
  for (let i = 0; i < RUNS; i++) {
    for (const sc of ["normal", "blocked"] as const) {
      const r = await run(sc, waitMs);
      results.push(r);
      console.log(`  ${sc.padEnd(8)} world@${r.navToWorldMs}ms · first canvas +${r.firstCanvasMs}ms · overlay gone +${r.overlayGoneMs}ms · full cast +${r.fullCastMs}ms · chars ${r.chars} · overlay ${r.overlayEver ? "shown" : "never"} · flat ${r.flat} · errors ${r.errors.length}`);
      const tag = `[${sc}${RUNS > 1 ? ` #${i + 1}` : ""}]`;
      if (!r.canvas) fails.push(`${tag} no canvas`);
      if (r.flat) fails.push(`${tag} fell to the flat map though WebGL works`);
      if (r.overlayGoneMs === null) fails.push(`${tag} the overlay «عم نجهّز المكتب…» never went`);
      else if (r.overlayGoneMs > MAX_FIRST_S * 1000) fails.push(`${tag} first frame after ${r.overlayGoneMs}ms (> ${MAX_FIRST_S}s)`);
      const want = sc === "blocked" ? total - bots : total;
      const got = Number((r.chars ?? "0/0").split("/")[0]);
      if (r.chars !== null && got < want) fails.push(`${tag} only ${got} of ${want} characters came`);
      if (r.chars === null && sc === "blocked") fails.push(`${tag} the page does not report its cast (data-world-chars)`);
      if (sc === "blocked" && r.chars !== null && got > want) fails.push(`${tag} ${got} real characters though ${BLOCKED} was blocked (expected ${want})`);
      for (const e of r.errors) fails.push(`${tag} console error: ${e}`);
    }
  }
  writeFileSync(path.join(OUT, `world-hang${PHONE ? "-phone" : ""}.json`), JSON.stringify({ base: BASE, phone: PHONE, desks: total, bots, maxFirstS: MAX_FIRST_S, results, fails }, null, 2) + "\n");
  if (fails.length) {
    console.log("\nFAILED:");
    for (const f of fails) console.log(`  ! ${f}`);
    process.exit(1);
  }
  console.log("\nOK: first frame in time, never the endless overlay, the blocked file lost only its own characters");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
