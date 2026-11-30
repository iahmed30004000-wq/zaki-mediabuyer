/**
 * WORLD · Phase 0 — THE DRIVER: one character per desk of the snapshot, built by the first factory that accepts the desk (`characters/index.ts`), walked by `world-walk.ts` from what the site says (`desk.at`, `desk.blocked`), and told its pose every
 * frame. It never decides where anybody goes: no desk working on a system means he sits where he sits. Owned by Phase 0 only.
 */
import * as THREE from "three";
import { spotIn, wx, wz } from "@/core/world-map";
import { newWalker, stepWalker } from "@/core/world-walk";
import type { WorldDeskView } from "@/core/world";
import { FACTORIES } from "./index";
import type { CharHandle, WorldContext } from "../types";

const sigOf = (d: WorldDeskView) => [d.kind, d.preset, d.avatarUrl, d.logoUrl, d.fem, d.off, d.name, d.tone].join("|");

export function createDriver(ctx: WorldContext) {
  const sigs = new Map<string, string>();
  const building = new Set<string>();
  let order = 0;
  const homeIndex = new Map<string, number>();

  const remove = (key: string) => {
    const c = ctx.chars[key];
    if (!c) return;
    ctx.scene.remove(c.rig.object);
    const i = ctx.hits.indexOf(c.rig.hit);
    if (i >= 0) ctx.hits.splice(i, 1);
    c.rig.dispose();
    delete ctx.chars[key];
    sigs.delete(key);
  };

  async function sync(): Promise<void> {
    const desks = ctx.state.desks;
    const keys = new Set(desks.map((d) => d.key));
    for (const k of Object.keys(ctx.chars)) if (!keys.has(k)) remove(k);
    for (const d of desks) {
      const sig = sigOf(d);
      if (sigs.get(d.key) === sig || building.has(d.key)) continue;
      building.add(d.key);
      try {
        const f = FACTORIES.find((x) => x.accepts(d));
        const rig = f ? await f.build(d, ctx) : null;
        // the desk may have changed or gone while the model loaded
        const now = ctx.state.desks.find((x) => x.key === d.key);
        if (!rig || !now) {
          rig?.dispose();
          continue;
        }
        const prev = ctx.chars[d.key];
        const walker = prev?.walker ?? newWalker(spotIn(ctx.layout, "home", homeIndex.get(d.key) ?? (homeIndex.set(d.key, order++), order - 1)));
        remove(d.key);
        rig.hit.userData = { ...rig.hit.userData, k: d.key };
        ctx.hits.push(rig.hit);
        ctx.scene.add(rig.object);
        const h: CharHandle = { key: d.key, rig, walker };
        ctx.chars[d.key] = h;
        sigs.set(d.key, sigOf(now));
      } finally {
        building.delete(d.key);
      }
    }
  }

  const last = new Map<string, { x: number; z: number; ry: number }>();
  function step(dt: number): void {
    const occ = (room: string) => Object.values(ctx.chars).filter((c) => c.walker.at === room && c.walker.phase !== "walk").length;
    for (const c of Object.values(ctx.chars)) {
      const desk = ctx.state.desks.find((d) => d.key === c.key);
      if (!desk) continue;
      const w = c.walker;
      stepWalker(w, desk.off ? { at: null, blocked: false } : { at: desk.at, blocked: desk.blocked }, dt, ctx.layout, occ);
      const x = wx(w.x);
      const z = wz(w.y);
      const l = last.get(c.key) ?? { x, z, ry: 0 };
      const dx = x - l.x;
      const dz = z - l.z;
      const moving = w.phase === "walk" && Math.abs(dx) + Math.abs(dz) > 1e-4;
      let ry = l.ry;
      if (moving) ry = Math.atan2(dx, dz);
      else if (w.phase !== "walk") ry = w.phase === "work" && w.at !== "home" ? Math.PI : 0;
      let d = ry - c.rig.object.rotation.y;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      c.rig.object.rotation.y += d * Math.min(1, dt * (moving ? 10 : 4));
      c.rig.object.position.set(x, 0.3, z);
      last.set(c.key, { x, z, ry });
      c.rig.update({
        phase: w.phase,
        moving,
        t: ctx.time,
        dt,
        desk,
        bubble: w.phase === "blocked" ? { kind: "bad", icon: null, text: "مسكّر!" } : w.phase === "work" && w.at !== "home" ? { kind: "work", icon: desk.icon, text: desk.line.slice(0, 18) } : null,
      });
    }
  }

  function dispose(): void {
    for (const k of Object.keys(ctx.chars)) remove(k);
    last.clear();
    void THREE;
  }
  return { sync, step, dispose };
}
