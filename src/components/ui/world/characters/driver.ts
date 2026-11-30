/**
 * WORLD · Phase 0 — THE DRIVER: one character per desk of the snapshot, built by the first factory that accepts the desk (`characters/index.ts`), walked by `world-walk.ts` from what the site says (`desk.at`, `desk.blocked`), and told its pose every
 * frame. It never decides where anybody goes: no desk working on a system means he sits where he sits. Owned by Phase 0 only.
 */
import * as THREE from "three";
import { spotIn, wx, wz } from "@/core/world-map";
import { newWalker, stepWalker } from "@/core/world-walk";
import type { WorldDeskView } from "@/core/world";
import { LOAD_TIMEOUT_MS, loadAll } from "../loading";
import { makeBubble } from "./bubble";
import { makeNameTag, type NameTag } from "./nametag";
import { buildPlaceholder } from "./placeholder";
import { FACTORIES } from "./index";
import type { Bubble } from "./bubble";
import type { CharacterRig, Pose, WorldContext } from "../types";

/** The name tag and the bubble the driver gives a rig that does not draw its own (the 3D models and the placeholders; the picture characters carry theirs). The tag of a placeholder arrives a moment after it. */
interface Label {
  tag: NameTag | null;
  bubble: Bubble;
  key: string;
}

const nameKey = (d: WorldDeskView) => `${d.name}|${d.logoUrl ?? ""}`;
const sigOf = (d: WorldDeskView) => [d.kind, d.preset, d.avatarUrl, d.logoUrl, d.fem, d.off, d.name, d.tone].join("|");
/** A desk whose character failed to come is not asked for again for this long (ms); its placeholder stays meanwhile. */
const RETRY_AFTER = 30_000;

export function createDriver(ctx: WorldContext) {
  /** the signature of what each desk's REAL character was built from (a placeholder has none) */
  const sigs = new Map<string, string>();
  const labels = new Map<string, Label>();
  const building = new Set<string>();
  const retryAt = new Map<string, number>();
  let order = 0;
  let gone = false;
  const homeIndex = new Map<string, number>();

  const remove = (key: string) => {
    const c = ctx.chars[key];
    if (!c) return;
    ctx.scene.remove(c.rig.object);
    const i = ctx.hits.indexOf(c.rig.hit);
    if (i >= 0) ctx.hits.splice(i, 1);
    const lab = labels.get(key);
    lab?.tag?.dispose?.();
    lab?.bubble.dispose?.();
    labels.delete(key);
    c.rig.dispose();
    delete ctx.chars[key];
    sigs.delete(key);
  };

  /** What is on screen, written on the host element (`data-world-chars="ready/total"`): the check script and the owner's devtools read it; nothing else does. */
  const publish = () => {
    const total = ctx.state.desks.length;
    const ready = Object.values(ctx.chars).filter((c) => c.ready).length;
    ctx.opts.host.dataset.worldChars = `${ready}/${total}`;
  };

  /** Puts a rig in the scene as the desk's character (the walker stays: whoever stood there goes on from where he is). `tag`: the driver's name tag for a rig that has none of its own (`undefined` = the rig carries its own, `null` = it comes a moment later). */
  function install(d: WorldDeskView, rig: CharacterRig, tag: NameTag | null | undefined, real: boolean): void {
    const prev = ctx.chars[d.key];
    const walker = prev?.walker ?? newWalker(spotIn(ctx.layout, "home", homeIndex.get(d.key) ?? (homeIndex.set(d.key, order++), order - 1)));
    remove(d.key);
    rig.hit.userData = { ...rig.hit.userData, k: d.key };
    ctx.hits.push(rig.hit);
    ctx.scene.add(rig.object);
    if (tag !== undefined) {
      const bubble = makeBubble(0.8);
      bubble.sprite.position.y = rig.height + 1.1;
      rig.object.add(bubble.sprite);
      if (tag) {
        tag.sprite.position.y = rig.height + 0.45;
        rig.object.add(tag.sprite);
      }
      labels.set(d.key, { tag, bubble, key: nameKey(d) });
    }
    ctx.chars[d.key] = { key: d.key, rig, walker, ready: real };
    if (real) sigs.set(d.key, sigOf(d));
    publish();
  }

  /** The placeholder of a desk: standing in its spot at once, its name tag arrives a moment after. */
  function standIn(d: WorldDeskView): void {
    const rig = buildPlaceholder(d);
    install(d, rig, null, false);
    void makeNameTag(d).then((tag) => {
      const lab = labels.get(d.key);
      if (gone || !lab || lab.tag || ctx.chars[d.key]?.rig !== rig) {
        tag.dispose?.();
        return;
      }
      tag.sprite.position.y = rig.height + 0.45;
      rig.object.add(tag.sprite);
      lab.tag = tag;
    });
  }

  /** The real character of a desk (a 3D model, a picture): swapped in the moment it is ready; if it never comes the placeholder stays. */
  async function buildOne(d: WorldDeskView): Promise<void> {
    try {
      const f = FACTORIES.find((x) => x.accepts(d));
      const rig = f ? await f.build(d, ctx) : null;
      // the desk may have changed or gone while the model loaded
      let now = ctx.state.desks.find((x) => x.key === d.key);
      if (gone || !rig || !now) {
        rig?.dispose();
        if (!rig && !gone) retryAt.set(d.key, Date.now() + RETRY_AFTER);
        return;
      }
      // the name tag is made BEFORE the swap, so the character never stands a frame without one
      const tag = rig.labelled ? undefined : await makeNameTag(now);
      now = ctx.state.desks.find((x) => x.key === d.key);
      if (gone || !now) {
        rig.dispose();
        (tag as NameTag | undefined)?.dispose?.();
        return;
      }
      retryAt.delete(d.key);
      install(d, rig, tag, true);
    } catch (e) {
      retryAt.set(d.key, Date.now() + RETRY_AFTER);
      console.error("character failed:", d.key, e instanceof Error ? e.message : e);
    } finally {
      building.delete(d.key);
    }
  }

  /**
   * Every desk of the snapshot has a character in the scene by the time this returns its promise: the real one if it is already there, else a placeholder in its spot (synchronous, so the first frame is never an empty office).
   * The real ones are built ALL AT ONCE (a model file is fetched once however many desks wear it) and each is swapped in the moment it arrives. The promise settles when they all have, or after `LOAD_TIMEOUT_MS`, whichever is first;
   * a late one still swaps in when it comes. A desk that failed keeps its placeholder and is tried again after a while, never the world.
   */
  function sync(): Promise<void> {
    const desks = ctx.state.desks;
    const keys = new Set(desks.map((d) => d.key));
    for (const k of Object.keys(ctx.chars)) if (!keys.has(k)) remove(k);
    for (const k of retryAt.keys()) if (!keys.has(k)) retryAt.delete(k);
    for (const d of desks) if (!ctx.chars[d.key]) standIn(d);
    publish();
    const now = Date.now();
    const todo = desks.filter((d) => !building.has(d.key) && sigs.get(d.key) !== sigOf(d) && (retryAt.get(d.key) ?? 0) <= now);
    for (const d of todo) building.add(d.key);
    return loadAll(
      todo.map((d) => () => buildOne(d)),
      LOAD_TIMEOUT_MS,
    ).then(() => undefined);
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
      const lab = labels.get(c.key);
      if (lab) {
        const nk = nameKey(desk);
        if (nk !== lab.key && lab.tag) {
          lab.key = nk;
          void lab.tag.refresh(desk);
        }
      }
      const bubble: Pose["bubble"] =
        w.phase === "blocked" ? { kind: "bad", icon: null, text: "مسكّر!" } : w.phase === "work" && w.at !== "home" ? { kind: "work", icon: desk.icon, text: desk.line.slice(0, 18) } : null;
      lab?.bubble.set(bubble, ctx.opts.iconSvg);
      c.rig.update({
        phase: w.phase,
        moving,
        t: ctx.time,
        dt,
        desk,
        bubble,
      });
    }
  }

  function dispose(): void {
    gone = true;
    for (const k of Object.keys(ctx.chars)) remove(k);
    labels.clear();
    last.clear();
    void THREE;
  }
  return { sync, step, dispose };
}
