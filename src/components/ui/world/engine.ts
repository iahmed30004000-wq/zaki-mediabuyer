/**
 * WORLD · T3a — THE ENGINE'S DOOR: builds the 3D world into an element and draws its first frame, with no React anywhere in sight. This is the entry of the standalone engine file (`scripts/world-engine-build.mjs` writes it as
 * `/world/engine/engine-<hash>.js`; the office's first HTML starts it from an inline script before the page's own scripts have even arrived) and also what the page itself loads when the standalone file is not there (a development
 * server, a build without the engine step, a file that could not be fetched). Everything it needs is three.js, the host and the modules: nothing of React, Next or the page.
 *
 * It does what `World3D` used to do inside its effect: the flat fallback decision (no WebGL), the wait for the lettering's face, the host, the first frame, the picture's fade, the resize watcher. It writes what it did on the registry
 * (`island.ts` `WorldRegistry`) so the page can adopt it.
 */
import type { WorldSnapshot } from "@/core/world";
import { worldFontReady } from "./font";
import { WorldHost } from "./host";
import { iconSvg } from "./icon-svg";
import { fadePoster, hasWebGL, type WorldRegistry } from "./island";
import { HOLD_MAX_MS, LOAD_TIMEOUT_MS, roomsKey } from "./loading";
import { mark } from "./marks";

/** Builds the world for `snapshot` into `node` and returns right after the first frame (or when the flat map has to be used). Never throws: a failure is written on the registry (`failed`). */
export async function startWorld(node: HTMLElement, snapshot: WorldSnapshot, reg: WorldRegistry, opts: { hold?: boolean } = {}): Promise<void> {
  mark("world:effect");
  reg.node = node;
  reg.key = roomsKey(snapshot.systems);
  // the inline script of the first HTML already made the context (and found there was one): no second check, no second context
  const made = reg.canvas && reg.gl ? { canvas: reg.canvas, gl: reg.gl } : null;
  if (!made && !hasWebGL()) {
    reg.state = "flat";
    return;
  }
  let built: WorldHost | null = null;
  try {
    // the lettering is in Changa, which the page asks for only here (font.ts): in already, in the usual case (the inline script asked for it)
    await worldFontReady();
    mark("world:font");
    if (reg.abandoned) return;
    mark("world:new-host");
    built = new WorldHost(
      {
        host: node,
        dark: document.documentElement.classList.contains("dark"),
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        iconSvg,
        onRoom: (k) => reg.cb.onRoom?.(k),
        onDesk: (k) => reg.cb.onDesk?.(k),
      },
      snapshot,
      made?.canvas,
    );
    // the renderer's file is asked for before the scene is built, not after: the browser reads (compiles) its code in the background while the scene is built
    const rendererFile = import("./webgl-renderer");
    rendererFile.catch(() => undefined);
    // the scene is built first, while the renderer's file — the biggest part of three.js (its shaders and the GL state), its own file, fetched in parallel with the rest of the engine (scripts/world-engine-build.mjs) — may still be on its way
    built.prepare();
    const { createRenderer } = await rendererFile;
    mark("world:renderer");
    if (reg.abandoned) {
      built.destroy();
      return;
    }
    built.attach(createRenderer(built.ctx.canvas, made?.gl));
    // mount() returns right after the first frame; the guard is for a browser that stalls, so the overlay can never stay for ever
    let stalled: ReturnType<typeof setTimeout> | undefined;
    const guard = new Promise<void>((res) => {
      stalled = setTimeout(res, LOAD_TIMEOUT_MS);
    });
    await Promise.race([built.mount({ ...(opts.hold ? { hold: true } : {}) }), guard]);
    clearTimeout(stalled);
    if (reg.abandoned) {
      built.destroy();
      return;
    }
    mark("world:mounted");
    // in this very task, not queued behind what the world does next: the picture's fade starts with the frame that was just drawn
    fadePoster(node, "frame", window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    mark("world:poster-fading");
    const host = built;
    const ro = new ResizeObserver(() => host.resize());
    ro.observe(node);
    reg.host = host;
    reg.destroy = () => {
      ro.disconnect();
      host.destroy();
      reg.host = null;
      reg.destroy = null;
      reg.resume = null;
    };
    if (opts.hold) {
      // started before the page was alive: the first frame is on the screen, the loop and the later builds wait for the page (it calls `reg.resume()` when it adopts the world) — its scripts need the main thread more than an animation nobody can touch yet.
      // A touch on the map, or a long wait, ends the hold at once.
      const resume = (): void => {
        node.removeEventListener("pointerdown", resume);
        clearTimeout(timer);
        host.resume();
      };
      const timer = setTimeout(resume, HOLD_MAX_MS);
      node.addEventListener("pointerdown", resume, { passive: true });
      reg.resume = resume;
    }
    reg.state = "ready";
  } catch (e) {
    console.error("world failed:", e instanceof Error ? e.message : e);
    built?.destroy();
    reg.state = "failed";
  }
}
