/**
 * WORLD · T3a — THE ISLAND: the map's box that the browser can start before React has woken up. No React and no three.js here (the page's own script and the first inline script both use it): plain strings and plain DOM.
 *
 * The server writes the island into the office's first HTML as plain markup — the picture of the empty office, the hint, the snapshot of the world as JSON and a tiny module script (`bootstrapScript`) that loads the 3D engine and builds the
 * map INTO this element, with no React in between (`engine.ts` `startWorld`). React renders the island with `dangerouslySetInnerHTML` (to React it is an opaque box: it never reads or rewrites what is inside) and, once the page is alive,
 * ADOPTS the host that is already running (`window.__mbWorld`) instead of building a second one; if the bootstrap did not run, failed, or built for another set of rooms, the page builds its own as before.
 *
 *  · `islandHtml`        — the markup inside the island (the picture and the hint; with `boot` also the JSON and the script, on the server only: a script put in by React in the browser must not run twice)
 *  · `bootstrapScript`   — the inline module script: wait for the page's first paint (D208), then ask for the engine's files and the face of the lettering, load the engine by its content-hashed address, hand it the island and the snapshot
 *  · `fadePoster`        — the picture's cross-fade, done on the DOM (`nextPosterPhase` from `poster.ts` says what comes next)
 *  · `adoptable`         — whether the page may take over a running host (pure, tested)
 */
import type { WorldSnapshot } from "@/core/world";
import { FONT_SAMPLE, FONT_WEIGHTS } from "./font";
import type { WorldHost } from "./host";
import { POSTER_ALT, POSTER_FADE_MS, POSTER_FADING_CLASS, POSTER_IMG_BASE_CLASS, POSTER_SHOWN_CLASS, POSTER_SIZE, POSTER_SRC, WORLD_HINT_CLASS, WORLD_HINT_TEXT, nextPosterPhase, type PosterVariant } from "./poster";

/** The attributes three.js's own renderer asks for when it makes its context (antialiased, opaque in effect, no stencil), written out for the inline script, which makes the context before the renderer exists. */
export const WORLD_GL_ATTRS = { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "default", failIfMajorPerformanceCaveat: false } as const;

export const ISLAND_ID = "world-island";
export const BOOT_JSON_ID = "world-boot";

/** What the engine file is called and which files it needs before it can run (the manifest `scripts/world-engine-build.mjs` writes; every address is `/world/engine/<name>.js`). */
export interface EngineRef {
  entry: string;
  preload: string[];
}

/** The state of the bootstrapped world, written on `window.__mbWorld` by the inline script and kept up to date by `startWorld`. */
export interface WorldRegistry {
  /** starting: the engine is on its way or building · ready: the first frame is drawn · flat: this browser has no WebGL · failed: the engine could not be loaded or built */
  state: "starting" | "ready" | "flat" | "failed";
  /** the element the host builds into (the island) */
  node: HTMLElement | null;
  /** the SET of rooms the world was built for (`roomsKey`) */
  key: string | null;
  host: WorldHost | null;
  /** where the taps go: React fills it in once the page is alive (before that a tap on a room does nothing, as it never did before the page woke up) */
  cb: { onRoom?: (key: string) => void; onDesk?: (key: string) => void };
  /** the page took the world over (or gave up waiting): a bootstrap that is still working must stop and build nothing */
  abandoned: boolean;
  /** resolves when the bootstrap is over, whatever came of it */
  ready: Promise<void>;
  done: () => void;
  /** stops the world (the host, the resize watcher) */
  destroy: (() => void) | null;
  /** lets a world that was started held (the first frame only) run on; the page calls it once it is alive */
  resume: (() => void) | null;
  /** the canvas and the WebGL context the inline script made while the engine was still coming (the context takes ≈ 60 ms to create: not on the first frame's own time) */
  canvas: HTMLCanvasElement | null;
  gl: WebGL2RenderingContext | null;
}

declare global {
  interface Window {
    __mbWorld?: WorldRegistry;
  }
}

/** A registry with nothing in it yet (`startWorld` fills it in). The inline script builds the same shape by hand. */
export function newRegistry(node: HTMLElement | null): WorldRegistry {
  let done: () => void = () => undefined;
  const ready = new Promise<void>((res) => {
    done = res;
  });
  return { state: "starting", node, key: null, host: null, cb: {}, abandoned: false, ready, done, destroy: null, resume: null, canvas: null, gl: null };
}

/**
 * May the page take over what the bootstrap built? Only a world that is on THIS element, that has not failed or been given up, and (once it is known) was built for the same set of rooms. Pure.
 *  · `none`   — nothing to adopt: the page builds its own
 *  · `adopt`  — wait for the bootstrap to finish, then use it
 */
export function adoptable(reg: WorldRegistry | undefined, node: HTMLElement | null, rooms: string): "none" | "adopt" {
  if (!reg || !node || reg.node !== node) return "none";
  if (reg.abandoned || reg.state === "failed") return "none";
  if (reg.key !== null && reg.key !== rooms) return "none";
  return "adopt";
}

/** The JSON of the snapshot as it goes inside a `<script>`: nothing in it can close the tag or open a comment. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const attr = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** The picture and the hint as plain markup: the same element, classes and size as `WorldPoster` / `WorldHint` (world-poster.tsx), so the first paint is the one it always was. */
export function posterHtml(variant: PosterVariant): string {
  return (
    `<img src="${attr(POSTER_SRC[variant])}" width="${POSTER_SIZE.width}" height="${POSTER_SIZE.height}" alt="${attr(POSTER_ALT)}" decoding="async" fetchpriority="high" draggable="false" data-world-poster="shown" ` +
    `class="${POSTER_IMG_BASE_CLASS} ${POSTER_SHOWN_CLASS}" style="transition-duration:${POSTER_FADE_MS}ms">`
  );
}
export function hintHtml(): string {
  return `<p class="${WORLD_HINT_CLASS}">${WORLD_HINT_TEXT}</p>`;
}

/** The longest the engine waits for the page's first paint before it starts anyway (ms): a hidden tab or a browser with no paint report never says «painted». */
export const WORLD_START_LATEST_MS = 3000;

/**
 * The inline module script. It runs as soon as the HTML parser reaches it (`async` keeps it from waiting for the end of the page), but it only makes the registry (cheap: the page's `World3D` finds it and waits on it) and then WAITS for the
 * page's first paint (D208): until the picture and the counters are on the screen the line and the processor belong to the page itself, not to a 3D engine nobody can see yet. After the first paint (`first-contentful-paint`, then one frame and a
 * turn; at the latest `WORLD_START_LATEST_MS`) it asks the browser for the engine's files together (`modulepreload`: the entry and what it needs, one round trip, not a chain), asks for the lettering's face (the signs and name tags measure text when they
 * are built), makes the WebGL context and loads the engine by its content-hashed address and hands it the island and the snapshot. Any failure is written on the registry; the page then builds the world itself, the way it did before this existed.
 * Where the browser has no way to wait for a paint (a test window), it starts at once.
 */
export function bootstrapScript(engineUrl: string, files: readonly string[] = []): string {
  const sample = JSON.stringify(FONT_SAMPLE);
  const weights = JSON.stringify(FONT_WEIGHTS);
  return (
    `(function(){var d=document,w=window,el=d.getElementById(${JSON.stringify(ISLAND_ID)}),j=d.getElementById(${JSON.stringify(BOOT_JSON_ID)});if(!el||!j)return;` +
    `var r={state:"starting",node:el,key:null,host:null,cb:{},abandoned:false,destroy:null,resume:null,canvas:null,gl:null,done:null};r.ready=new Promise(function(f){r.done=f});w.__mbWorld=r;` +
    `var go=function(){` +
    // the engine's files all at once, at normal priority (the page's own scripts were asked for first)
    `try{${JSON.stringify(files)}.forEach(function(h){var l=d.createElement("link");l.rel="modulepreload";l.href=h;d.head.appendChild(l)})}catch(e){}` +
    `try{var v=getComputedStyle(d.documentElement).getPropertyValue("--font-changa").trim()||'"Changa"';${weights}.forEach(function(x){d.fonts.load(x+" 40px "+v,${sample}).catch(function(){})})}catch(e){}` +
    // the WebGL context is made on a canvas of its own, while the engine's files are still on the way: the context is made by the GPU process and takes about 60 ms, which would otherwise be on the first frame's own time. No WebGL: the flat map, and the engine is not even started.
    `var c=d.createElement("canvas"),g=null;try{g=c.getContext("webgl2",${JSON.stringify(WORLD_GL_ATTRS)})}catch(e){}` +
    `if(!g){r.state="flat";r.done();return}r.canvas=c;r.gl=g;` +
    `import(${JSON.stringify(engineUrl)}).then(function(m){return m.startWorld(el,JSON.parse(j.textContent),r,{hold:true})}).catch(function(e){console.error("world engine failed:",e&&e.message||e);if(r.state==="starting"){r.state="failed";try{g.getExtension("WEBGL_lose_context").loseContext()}catch(x){}}}).then(function(){r.done()})};` +
    `var on=false,start=function(){if(on)return;on=true;go()};` +
    `if(!w.requestAnimationFrame||!w.setTimeout){start();return}` +
    `w.setTimeout(start,${WORLD_START_LATEST_MS});` +
    `var later=function(){w.requestAnimationFrame(function(){w.setTimeout(start,0)})};` +
    `try{var po=new PerformanceObserver(function(l){if(l.getEntries().some(function(e){return e.name==="first-contentful-paint"})){po.disconnect();later()}});po.observe({type:"paint",buffered:true})}catch(e){later()}` +
    `})();`
  );
}

/**
 * What goes inside the island. Always the picture (unless `poster` is `none`: the picture is being taken itself) and the hint. With `boot` (the server only) also the snapshot as JSON and the bootstrap script — in the browser React sets this markup with
 * `innerHTML`, which never runs a script, and a client-side visit to the office has no snapshot of its own to start from: the page builds the world after it is alive, as it always did.
 */
export function islandHtml(opts: { variant: PosterVariant | null; boot?: { engine: EngineRef; snapshot: WorldSnapshot } | null }): string {
  const parts = [opts.variant ? posterHtml(opts.variant) : "", hintHtml()];
  if (opts.boot) {
    parts.push(`<script type="application/json" id="${BOOT_JSON_ID}">${jsonForScript(opts.boot.snapshot)}</script>`);
    parts.push(`<script type="module" async>${bootstrapScript(opts.boot.engine.entry, [opts.boot.engine.entry, ...opts.boot.engine.preload])}</script>`);
  }
  return parts.join("");
}

/** Does this browser have WebGL? (A phone with it switched off, an old one, a test browser: the world falls back to the flat map.) */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The first frame is drawn: the hint goes at once, and the picture cross-fades away (opacity only, then removed), instantly with reduced motion. It is the DOM twin of the states in `poster.ts`; it runs in the very task that drew the frame.
 * `flat` (no WebGL): the picture goes at once.
 */
export function fadePoster(node: HTMLElement, event: "frame" | "flat", reducedMotion: boolean): void {
  node.querySelectorAll("p").forEach((p) => p.remove());
  const img = node.querySelector<HTMLElement>("[data-world-poster]");
  if (!img) return;
  const next = nextPosterPhase("shown", event, reducedMotion);
  if (next === "gone") {
    img.remove();
    return;
  }
  img.setAttribute("data-world-poster", "fading");
  img.setAttribute("aria-hidden", "true");
  img.classList.remove(...POSTER_SHOWN_CLASS.split(" "));
  img.classList.add(...POSTER_FADING_CLASS.split(" "));
  let removed = false;
  const remove = (): void => {
    if (removed) return;
    removed = true;
    img.remove();
  };
  img.addEventListener("transitionend", remove);
  // a hidden tab never reports the end of a transition: a timer a little longer than the fade removes it anyway
  setTimeout(remove, POSTER_FADE_MS + 120);
}
