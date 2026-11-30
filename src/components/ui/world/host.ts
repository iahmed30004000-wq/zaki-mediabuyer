/**
 * WORLD · Phase 0 — THE HOST: builds the context, runs the modules (`modules/index.ts`) and the walkers (`characters/driver.ts`), draws, and cleans up. It draws nothing itself. Owned by Phase 0 only.
 */
import * as THREE from "three";
import { mapLayout, sectionsFor } from "@/core/world-map";
import type { WorldSnapshot } from "@/core/world";
import { ASSETS } from "./assets";
import { createDriver } from "./characters/driver";
import { MODULES } from "./modules";
import type { WorldContext, WorldOptions } from "./types";

export class WorldHost {
  readonly ctx: WorldContext;
  private raf = 0;
  private last = 0;
  private disposed = false;
  private driver: ReturnType<typeof createDriver>;

  constructor(opts: WorldOptions, state: WorldSnapshot) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.ctx = {
      opts,
      renderer,
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(34, 1, 0.5, 300),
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
    this.driver = createDriver(this.ctx);
  }

  /** Builds the world (every module's init, in order), puts the canvas in the host element and starts drawing. */
  async mount(): Promise<void> {
    const { ctx } = this;
    for (const m of MODULES) await m.init?.(ctx);
    if (this.disposed) return;
    ctx.opts.host.appendChild(ctx.renderer.domElement);
    this.resize();
    await this.driver.sync();
    this.start();
  }

  /** The site's latest word (every 3 s). Characters for new desks are built, gone desks removed. */
  setState(state: WorldSnapshot): void {
    this.ctx.state = state;
    void this.driver.sync();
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
    const { ctx } = this;
    ctx.time += dt;
    this.driver.step(dt);
    for (const m of MODULES) m.update?.(ctx, dt, ctx.time);
    ctx.renderer.render(ctx.scene, ctx.camera);
  }

  destroy(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const { ctx } = this;
    this.driver.dispose();
    for (const m of [...MODULES].reverse()) m.dispose?.(ctx);
    ctx.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => {
        (x as THREE.MeshBasicMaterial).map?.dispose?.();
        x.dispose();
      });
    });
    ctx.renderer.dispose();
    ctx.renderer.domElement.remove();
  }
}
