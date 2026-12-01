/**
 * T2a — «is the lighter model the same picture?»: draws the same people twice, from two folders of model files, and counts the pixels that differ.
 *
 *   npx tsx scripts/world-models-diff.ts <folder-before> <folder-after> <out-dir> [--size=150,260] [--threshold=10]
 *
 * Each model is drawn with the world's own colours (`characterLook` → `materialColor`, the same recolour `rig.ts` does), the world's light and tone mapping (ACES, sRGB, the hemisphere light and the sun of `env.ts`), the camera of the map
 * (fov 34), at two sizes: 150 device px tall (= the default zoom on a phone: a person is 60–90 px tall at 2×) and 260 (= the closest zoom), in the five poses the world plays (idle · walk · work/sit · yes · fail) at a fixed moment of each clip.
 * Playwright chromium with SwiftShader WebGL; the models and three.js are served from disk through `page.route` (no network, no site needed). It writes `<out-dir>/<model>-<pose>-<size>-{before,after,diff}.png`, `diff.json` and prints a table;
 * a pixel counts as different when any channel is more than `--threshold` (of 255) apart (default 10: the S4 look checks used the same). Exit 1 when any model/pose/size is above 0.5 % of the pixels of the figure's box.
 */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { characterLook, materialColor } from "../src/components/ui/world/characters/gltf/look";

interface Page {
  route(url: string, fn: (r: { fulfill(o: { body: Buffer | string; contentType?: string; status?: number }): Promise<void>; request(): { url(): string } }) => Promise<void>): Promise<void>;
  goto(url: string): Promise<unknown>;
  evaluate<T>(fn: string): Promise<T>;
  waitForFunction(fn: string, arg?: unknown, o?: { timeout?: number }): Promise<unknown>;
  on(event: "console" | "pageerror", cb: (m: { text?(): string; message?: string }) => void): void;
}
interface Browser {
  newPage(o?: Record<string, unknown>): Promise<Page>;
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
const sharp = createRequire(import.meta.url)("sharp") as (b: Buffer, o?: Record<string, unknown>) => { raw(): { toBuffer(o: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number; channels: number } }> }; png(): { toBuffer(): Promise<Buffer> } };

const args = process.argv.slice(2);
const flag = (n: string): string | undefined => args.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const [BEFORE_ARG, AFTER_ARG, OUT_ARG] = args.filter((a) => !a.startsWith("--"));
if (!BEFORE_ARG || !AFTER_ARG || !OUT_ARG) {
  console.error("usage: npx tsx scripts/world-models-diff.ts <folder-before> <folder-after> <out-dir> [--size=150,260] [--threshold=10]");
  process.exit(2);
}
const [BEFORE, AFTER, OUT]: [string, string, string] = [BEFORE_ARG, AFTER_ARG, OUT_ARG];
const SIZES = (flag("size") ?? "150,260").split(",").map(Number);
const THRESHOLD = Number(flag("threshold") ?? 10);
const GATE = 0.5;
const ROOT = path.resolve(import.meta.dirname, "..");
const THREE_DIR = path.join(ROOT, "node_modules/three");

const POSES: Record<"person" | "bot", { pose: string; clip: string; t: number }[]> = {
  person: [
    { pose: "idle", clip: "Idle", t: 0.7 },
    { pose: "walk", clip: "Walk", t: 0.4 },
    { pose: "fail", clip: "Defeat", t: 0.5 },
    { pose: "yes", clip: "PickUp", t: 0.4 },
  ],
  bot: [
    { pose: "idle", clip: "Idle", t: 0.7 },
    { pose: "walk", clip: "Walking", t: 0.4 },
    { pose: "work", clip: "Sitting", t: 0.3 },
    { pose: "yes", clip: "Yes", t: 0.4 },
    { pose: "fail", clip: "No", t: 0.5 },
  ],
};

/** The page: three.js from the repo's node_modules (an import map), one canvas, the world's light, one model drawn at a pose on demand. */
const HTML = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><canvas id="c"></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
window.draw = async (set, file, look, clip, t, px) => {
  const g = await loader.loadAsync("/models/" + set + "/" + file);
  const box = new THREE.Box3().setFromObject(g.scene); const h = box.max.y - box.min.y || 1;
  const root = g.scene; root.scale.setScalar(look.height / h);
  root.traverse((o) => { if (!o.isMesh) return; const src = o.material; const c = src.clone(); const col = look.colors[(src.name || "").toLowerCase()]; if (col) c.color.set(col); c.roughness = 0.7; c.metalness = look.isBot ? 0.2 : 0; o.material = c; o.frustumCulled = false; });
  const scene = new THREE.Scene(); scene.background = new THREE.Color("#DCEBFF"); scene.add(root);
  scene.add(new THREE.HemisphereLight("#FFFFFF", "#B9A792", 0.62 * Math.PI));
  const sun = new THREE.DirectionalLight("#FFF1DA", 0.78 * Math.PI); sun.position.set(-18, 40, 22); scene.add(sun);
  const mixer = new THREE.AnimationMixer(root);
  const a = g.animations.find((x) => x.name === clip); if (!a) throw new Error("no clip " + clip + " in " + file);
  mixer.clipAction(a).play(); mixer.setTime(t);
  root.updateMatrixWorld(true);
  const W = Math.round(px * 0.9), H = Math.round(px * 1.25);
  renderer.setSize(W, H, false);
  const cam = new THREE.PerspectiveCamera(34, W / H, 0.5, 300);
  const dist = (look.height * H / px) / (2 * Math.tan((17 * Math.PI) / 180));
  cam.position.set(0, look.height * 0.5 + dist * 0.35, dist * 0.94); cam.lookAt(0, look.height * 0.5, 0);
  renderer.render(scene, cam);
  const png = canvas.toDataURL("image/png");
  scene.traverse((o) => { o.geometry && o.geometry.dispose(); });
  return png;
};
window.ready = true;
</script>`;

const lookOf = (file: string) => {
  const name = file.replace(/\.glb$/, "");
  const bot = name === "RobotExpressive";
  const owner = name === "Casual2_Male";
  const fem = name.endsWith("_Female");
  const l = characterLook({ key: bot ? "bot-key" : `person-${name}`, kind: bot ? "agent" : owner ? "owner" : "person", fem, tone: 2, off: false });
  const colors: Record<string, string> = {};
  for (const m of ["shirt", "pants", "black", "hair", "skin", "face", "main", "grey"]) {
    const c = materialColor(l, m);
    if (c) colors[m] = c;
  }
  return { height: l.height, isBot: l.isBot, colors };
};

async function main(): Promise<void> {
  const files = readdirSync(BEFORE).filter((f) => f.endsWith(".glb")).sort();
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const page = await browser.newPage({ viewport: { width: 600, height: 600 } });
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  const sets: Record<string, string> = { before: path.resolve(BEFORE), after: path.resolve(AFTER) };
  await page.route("http://t2.local/**", async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === "/") return r.fulfill({ body: HTML, contentType: "text/html" });
    let file: string;
    if (u.pathname.startsWith("/three/")) file = path.join(THREE_DIR, u.pathname.slice("/three/".length));
    else {
      const [, , set, name] = u.pathname.split("/");
      file = path.join(sets[set as string] as string, name as string);
    }
    try {
      const ct = file.endsWith(".js") ? "text/javascript" : "application/octet-stream";
      return await r.fulfill({ body: readFileSync(file), contentType: ct });
    } catch {
      return r.fulfill({ body: "missing", status: 404 });
    }
  });
  await page.goto("http://t2.local/");
  await page.waitForFunction("window.ready === true", undefined, { timeout: 20_000 });
  const rows: { model: string; pose: string; px: number; diffPct: number }[] = [];
  for (const f of files) {
    const look = lookOf(f);
    for (const p of POSES[look.isBot ? "bot" : "person"]) {
      for (const px of SIZES) {
        const shot = async (set: string): Promise<Buffer> => {
          const url = await page.evaluate<string>(`window.draw(${JSON.stringify(set)}, ${JSON.stringify(f)}, ${JSON.stringify(look)}, ${JSON.stringify(p.clip)}, ${p.t}, ${px})`);
          return Buffer.from(url.split(",")[1] as string, "base64");
        };
        const [a, b] = [await shot("before"), await shot("after")];
        const ra = await sharp(a).raw().toBuffer({ resolveWithObject: true });
        const rb = await sharp(b).raw().toBuffer({ resolveWithObject: true });
        const { width, height, channels } = ra.info;
        const diff = Buffer.alloc(width * height * 3);
        let bad = 0;
        let figure = 0;
        for (let i = 0; i < width * height; i++) {
          let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((ra.data[i * channels + c] as number) - (rb.data[i * channels + c] as number)));
          // the figure's pixels = those that differ from the sky in either picture (the share is of the figure, not of the empty box around it)
          const sky = (img: Buffer) => Math.abs((img[i * channels] as number) - 0xdc) + Math.abs((img[i * channels + 1] as number) - 0xeb) + Math.abs((img[i * channels + 2] as number) - 0xff) < 12;
          if (!sky(ra.data) || !sky(rb.data)) figure++;
          if (d > THRESHOLD) {
            bad++;
            diff[i * 3] = 255;
          } else {
            diff[i * 3] = diff[i * 3 + 1] = diff[i * 3 + 2] = (ra.data[i * channels] as number) >> 1;
          }
        }
        const pct = (bad / Math.max(1, figure)) * 100;
        const base = path.join(OUT, `${f.replace(/\.glb$/, "")}-${p.pose}-${px}`);
        writeFileSync(`${base}-before.png`, a);
        writeFileSync(`${base}-after.png`, b);
        writeFileSync(`${base}-diff.png`, await sharp(diff, { raw: { width, height, channels: 3 } }).png().toBuffer());
        rows.push({ model: f.replace(/\.glb$/, ""), pose: p.pose, px, diffPct: Math.round(pct * 1000) / 1000 });
      }
    }
  }
  await browser.close();
  writeFileSync(path.join(OUT, "diff.json"), JSON.stringify(rows, null, 2));
  console.log("model · pose · px · % of the figure's pixels that differ (> " + THRESHOLD + "/255)");
  for (const r of rows) console.log(`${r.model.padEnd(16)} ${r.pose.padEnd(5)} ${String(r.px).padStart(4)}  ${r.diffPct.toFixed(3)} %`);
  const worst = rows.reduce((m, r) => (r.diffPct > m.diffPct ? r : m), rows[0]!);
  console.log(`worst: ${worst.model} ${worst.pose} ${worst.px}px = ${worst.diffPct} %  (gate ${GATE} %)`);
  if (worst.diffPct > GATE) process.exit(1);
}
void main();
