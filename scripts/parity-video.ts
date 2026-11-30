/**
 * LEGO PARITY P6 — THE 10-SECOND VIDEO of the site (docs/lego/shots/PARITY/demo-10s.webm + demo-10s.gif), 390 × 844.
 *
 *   NODE_PATH=$(npm root -g):$PWD/node_modules npx tsx scripts/parity-video.ts <site-base-url> <out-dir>
 *
 * Three clips of the REAL lego screens, joined: (a) the office loading — from the navigation, the first frame, to the world with its characters arriving; (b) a task card advancing through its pieces, one of them
 * stopping and Claude taking it over; (c) a rule catching. Each clip is a page of the dev harness (`/dev/parity/live?seg=…`): the SAME screen components production draws, fed a short sequence of real-shaped states
 * (src/lego/fixtures/live.ts) by a timer that lives in the harness only. THE SANDBOX HAS NO LIVE RUNS, so the states are fixtures, not the site's own data — docs/lego/shots/PARITY/NOTES.md says so too.
 * Needs a running dev server (MOCK_MODE=1 AUTH_REQUIRED=0), Playwright's chromium with software WebGL, and ffmpeg. The gif is kept under 3 MB (the frame rate and the width go down until it is).
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

interface Page {
  goto(url: string, o?: { waitUntil?: string; timeout?: number }): Promise<unknown>;
  addInitScript(s: string): Promise<void>;
  video(): { path(): Promise<string> } | null;
  waitForTimeout(ms: number): Promise<void>;
}
interface Context {
  newPage(): Promise<Page>;
  addCookies(c: { name: string; value: string; url: string }[]): Promise<void>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o: { viewport: { width: number; height: number }; deviceScaleFactor: number; locale: string; timezoneId: string; colorScheme: string; recordVideo: { dir: string; size: { width: number; height: number } } }): Promise<Context>;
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
const [baseArg, outArg] = args.filter((a) => !a.startsWith("--"));
/** `--clips office,rules` makes a shorter video of those clips only (for a try-out). */
const picked = (args.find((a) => a.startsWith("--clips="))?.slice(8) ?? "").split(",").filter(Boolean);
if (!baseArg || !outArg) {
  console.error("usage: npx tsx scripts/parity-video.ts <site-base-url> <out-dir>");
  process.exit(2);
}
const BASE = baseArg.replace(/\/$/, "");
const OUT = path.join(path.resolve(outArg), "PARITY");
const VIEW = { width: 390, height: 844 };
const WEBGL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];
const MAX_GIF = 3 * 1024 * 1024;
/** The dev overlay of Next (the round «N» badge) is not part of the site. */
const HIDE_DEV = `document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s); });`;

/** The clips, in order: what they show, the page, the second (from the navigation) the clip starts at and how long it lasts. Together: 10 seconds. */
const ALL_CLIPS = [
  { id: "office", what: "the office loading: the first frame, then the characters arriving", url: "/dev/parity/live?seg=office", from: 0, seconds: 4.6 },
  { id: "tasks", what: "a task card advancing through its pieces; one stops and Claude takes it over", url: "/dev/parity/live?seg=tasks", from: 0.4, seconds: 3 },
  { id: "rules", what: "a rule catching", url: "/dev/parity/live?seg=rules", from: 0.6, seconds: 2.4 },
] as const;
const CLIPS = ALL_CLIPS.filter((c) => !picked.length || picked.includes(c.id));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ffmpeg = (...a: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: "inherit" });

async function record(browser: Browser, clip: (typeof CLIPS)[number], dir: string): Promise<{ file: string; lead: number }> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, locale: "ar", timezoneId: "Asia/Amman", colorScheme: "light", recordVideo: { dir, size: VIEW } });
  await ctx.addCookies([{ name: "mb_theme", value: "zaki", url: BASE }]);
  const created = Date.now();
  const page = await ctx.newPage();
  await page.addInitScript(HIDE_DEV);
  // warm the page first (a dev server compiles on the first visit), so that the clip shows a normal load, not a compile
  const lead = (Date.now() - created) / 1000;
  await page.goto(BASE + clip.url, { waitUntil: "load", timeout: 180_000 });
  await sleep((clip.from + clip.seconds + 1) * 1000);
  const v = page.video();
  await ctx.close();
  return { file: await v!.path(), lead };
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const tmp = mkdtempSync(path.join(tmpdir(), "parity-video-"));
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ args: WEBGL_ARGS });
  // a dev server compiles each page on its first visit: visit them once, unrecorded
  for (const c of CLIPS) {
    const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, locale: "ar", timezoneId: "Asia/Amman", colorScheme: "light", recordVideo: { dir: path.join(tmp, "warm"), size: VIEW } });
    const p = await ctx.newPage();
    await p.goto(BASE + c.url, { waitUntil: "load", timeout: 180_000 }).catch(() => undefined);
    await sleep(1500);
    await ctx.close();
  }
  const parts: string[] = [];
  for (const c of CLIPS) {
    const { file, lead } = await record(browser, c, path.join(tmp, c.id));
    const part = path.join(tmp, `${c.id}.mp4`);
    // trim to the clip's window (the video starts when the page is created; the navigation starts `lead` seconds later), 12 frames a second
    ffmpeg("-ss", String(lead + c.from), "-t", String(c.seconds), "-i", file, "-vf", `fps=12,scale=${VIEW.width}:${VIEW.height}:flags=lanczos,setsar=1`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", part);
    parts.push(part);
    console.log(`clip ${c.id}: ${c.what}`);
  }
  await browser.close();
  const list = path.join(tmp, "list.txt");
  execFileSync("bash", ["-c", `printf "file '%s'\\n" ${parts.map((p) => `'${p}'`).join(" ")} > '${list}'`]);
  const joined = path.join(tmp, "joined.mp4");
  ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined);
  const webm = path.join(OUT, "demo-10s.webm");
  ffmpeg("-i", joined, "-t", "10", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "34", "-an", webm);
  // the gif: one palette for the whole clip; fewer frames / a narrower picture until it is under 3 MB
  const gif = path.join(OUT, "demo-10s.gif");
  for (const [fps, width] of [[10, 390], [8, 390], [8, 330], [6, 300]] as const) {
    const pal = path.join(tmp, "pal.png");
    ffmpeg("-i", joined, "-t", "10", "-vf", `fps=${fps},scale=${width}:-1:flags=lanczos,palettegen=max_colors=96:stats_mode=diff`, pal);
    ffmpeg("-i", joined, "-i", pal, "-t", "10", "-lavfi", `fps=${fps},scale=${width}:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, gif);
    const bytes = statSync(gif).size;
    console.log(`gif ${fps} fps, ${width} px wide: ${(bytes / 1024).toFixed(0)} KB`);
    if (bytes <= MAX_GIF) break;
  }
  console.log(`webm ${(statSync(webm).size / 1024).toFixed(0)} KB`);
  rmSync(tmp, { recursive: true, force: true });
}

void main();
