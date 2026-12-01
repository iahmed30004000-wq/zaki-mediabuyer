/**
 * WORLD · Phase 0 — THE HOST: builds the context, runs the modules (`modules/index.ts`) and the walkers (`characters/driver.ts`), draws, and cleans up. It draws nothing itself. Owned by Phase 0 only.
 */
import { Material, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { mapLayout, sectionsFor } from "@/core/world-map";
import type { WorldSnapshot } from "@/core/world";
import { ASSETS } from "./assets";
import { createDriver } from "./characters/driver";
import { mark } from "./marks";
import { MODULES } from "./modules";
import type { WorldContext, WorldModule, WorldOptions } from "./types";

/**
 * The modules that are not needed for the first frame: the rooms of the street themselves (off-screen at the default camera: the first frame is the office) and the racks, lamps and panels in them (`room-props`). Same order as `MODULES`.
 * The screens are NOT here: the TV and the monitors of the office are in the first frame (a blue plate there would show for seconds), and the screens module looks for the slots of the rooms again every frame, so a room that comes later is painted by itself.
 */
const LATER: ReadonlySet<string> = new Set(["rooms", "room-props"]);

export class WorldHost {
  readonly ctx: WorldContext;
  private raf = 0;
  private last = 0;
  private disposed = false;
  /** the modules whose `init` has run (only those are updated and disposed) */
  private inited = new Set<WorldModule>();
  private driver: ReturnType<typeof createDriver>;

  constructor(opts: WorldOptions, state: WorldSnapshot) {
    const renderer = new WebGLRenderer({ antialias: true, alpha: false });
    this.ctx = {
      opts,
      renderer,
      scene: new Scene(),
      camera: new PerspectiveCamera(34, 1, 0.5, 300),
      layout: mapLayout(sectionsFor(state.systems.map((s) => s.key))),
      state,
      rooms: {},
      home: null,
      chars: {},
      anchors: {},
      hits: [],
      sway: [],
      controls: null,
      time: 0,
      paused: false,
      setPaused: (p) => this.setPaused(p),
      assets: ASSETS,
    };
    // the real characters wait for the first frame: `initLater` releases them (T2b)
    this.driver = createDriver(this.ctx);
  }

  /**
   * Builds the world and draws its FIRST FRAME, then returns. The first frame is the environment: ground, the office, the rooms and their signs (the modules of `FIRST_FRAME`, quick and synchronous). The canvas goes in the page, one frame is drawn, the loop
   * starts, and only then come the things that are not needed to see the office (`LATER`: the rooms of the street and the racks and lamps in them), one module after the other and each in small turns so the frames keep coming, and the characters (placeholders in their spots at once, the real ones
   * swapped in one by one as their files arrive: `characters/driver.ts`). Nothing slow is waited for: an init that answers with a promise carries on beside the loop. A module that throws loses only itself, never the office.
   */
  async mount(): Promise<void> {
    const { ctx } = this;
    mark("world:mount");
    for (const m of MODULES) if (!LATER.has(m.id)) this.initModule(m);
    if (this.disposed) return;
    mark("world:first-modules");
    ctx.opts.host.appendChild(ctx.renderer.domElement);
    this.resize();
    // the people: a placeholder in every desk's spot (synchronous), the real characters follow without blocking anything
    this.syncDriver();
    mark("world:characters-stand-in");
    this.drawFrame(0);
    mark("world:first-frame");
    this.start();
    this.initLater();
  }

  /** Runs a module's `init`. A module that answers with a promise (it builds in turns) carries on beside the loop; the promise comes back so the later modules can wait for it. A module that throws loses only itself. */
  private initModule(m: WorldModule): Promise<void> | undefined {
    let pending: Promise<void> | undefined;
    try {
      const r = m.init?.(this.ctx);
      mark(`world:init:${m.id}`);
      if (r && typeof (r as Promise<void>).then === "function") {
        pending = (r as Promise<void>).then(
          () => mark(`world:done:${m.id}`),
          (e: unknown) => console.error(`world module ${m.id} failed:`, e instanceof Error ? e.message : e),
        );
      }
    } catch (e) {
      console.error(`world module ${m.id} failed:`, e instanceof Error ? e.message : e);
    }
    this.inited.add(m);
    return pending;
  }

  /**
   * The modules of `LATER`, in their order, one per turn. They start AFTER the first frame has been given to the screen (the next animation frame), not in the same breath: a long turn straight after the draw kept the picture from reaching the screen, and kept the page from
   * swapping its stand-in picture for the map. A tab that is hidden has no animation frames, so a timer starts them anyway.
   */
  private initLater(): void {
    const todo = MODULES.filter((m) => LATER.has(m.id));
    // one after the other: the racks need the rooms to be all there
    const next = () => {
      const m = todo.shift();
      if (!m || this.disposed) return;
      void Promise.resolve(this.initModule(m)).then(() => setTimeout(next, 0));
    };
    let started = false;
    const go = () => {
      if (started) return;
      started = true;
      // the first frame is on the screen: now the people's files may be asked for (T2b), then the rooms of the street are built beside them
      this.driver.release();
      setTimeout(next, 0);
    };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => go());
    setTimeout(go, 1000);
  }

  /** The site's latest word (every 5 s). Characters for new desks are built, gone desks removed. The rooms are never rebuilt here: the signs repaint in place. */
  setState(state: WorldSnapshot): void {
    this.ctx.state = state;
    this.syncDriver();
  }

  private syncDriver(): void {
    this.driver.sync().catch((e: unknown) => console.error("world characters failed:", e instanceof Error ? e.message : e));
  }

  /** One frame: the walkers, the modules that are built, the picture. */
  private drawFrame(dt: number): void {
    const { ctx } = this;
    ctx.time += dt;
    this.driver.step(dt);
    for (const m of MODULES) if (this.inited.has(m)) m.update?.(ctx, dt, ctx.time);
    ctx.renderer.render(ctx.scene, ctx.camera);
  }

  resize(): void {
    const { host } = this.ctx.opts;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    this.ctx.renderer.setSize(w, h, false);
    this.ctx.camera.aspect = w / h;
    this.ctx.camera.updateProjectionMatrix();
  }

  private setPaused(p: boolean): void {
    this.ctx.paused = p;
    if (!p) this.start();
  }

  private start(): void {
    if (this.raf || this.disposed || this.ctx.paused) return;
    this.last = 0;
    this.raf = requestAnimationFrame((ts) => this.loop(ts));
  }

  private loop(ts: number): void {
    this.raf = 0;
    if (this.disposed || this.ctx.paused) return;
    this.raf = requestAnimationFrame((n) => this.loop(n));
    const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0;
    this.last = ts;
    this.drawFrame(dt);
  }

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const { ctx } = this;
    this.driver.dispose();
    for (const m of [...MODULES].reverse()) if (this.inited.has(m)) m.dispose?.(ctx);
    ctx.scene.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose?.();
      const mt = m.material as Material | Material[] | undefined;
      (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => {
        (x as MeshBasicMaterial).map?.dispose?.();
        x.dispose();
      });
    });
    ctx.renderer.dispose();
    ctx.renderer.domElement.remove();
  }
}
