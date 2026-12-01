/**
 * WORLD · Phase 0 — THE DRIVER: one character per desk of the snapshot, built by the first factory that accepts the desk (`characters/index.ts`), walked by `world-walk.ts` from what the site says (`desk.at`, `desk.blocked`), and told its pose every
 * frame. It never decides where anybody goes: no desk working on a system means he sits where he sits. Owned by Phase 0 only.
 */
import { homeView } from "@/core/world-camera";
import { spotIn, wx, wz } from "@/core/world-map";
import { newWalker, stepWalker } from "@/core/world-walk";
import type { WorldDeskView } from "@/core/world";
import { breathe, timed } from "../pace";
import { BUILD_PARALLEL, LOAD_TIMEOUT_MS, buildOrder, modelNeeds } from "../loading";
import { warmFiles } from "./gltf/files";
import { mark } from "../marks";
import { makeBubble } from "./bubble";
import { makeNameTag, type NameTag } from "./nametag";
import { buildPlaceholder } from "./placeholder";
import type { Bubble } from "./bubble";
import type { CharacterFactory, CharacterRig, Pose, WorldContext } from "../types";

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

/**
 * T2b: the real characters (a model file, a picture) are NOT asked for until `release()` — the host calls it after the first 3D frame has been given to the screen, so no model file and no loader runs before it. Then they come `BUILD_PARALLEL` at a time, in `buildOrder`
 * (the owner, the ones working, then the nearest), a quiet moment whenever the work of the turn is used up (`pace.ts`), and the stand-ins stay until each real one arrives. `released: true` starts released (a world that is already drawn, and the tests).
 */
export function createDriver(ctx: WorldContext, opts: { released?: boolean } = {}) {
  let released = opts.released ?? false;
  /**
   * The factories (the 3D model loader, the skeleton clone, the pictures) are a chunk of their own, asked for when the real characters are (T2b/T2c): the first frame has only stand-ins, which need none of it.
   */
  let factories: Promise<readonly CharacterFactory[]> | null = null;
  const loadFactories = (): Promise<readonly CharacterFactory[]> => (factories ??= import("./index").then((m) => m.FACTORIES));
  /** desks whose stand-in still waits for its name tag (made after the first frame, one per quiet moment) */
  const tagWait: string[] = [];
  let tagging = false;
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
    if (ready > 0 && !marked.first) {
      marked.first = true;
      mark("world:cast-first");
    }
    if (ready > 0 && ready === total && !marked.full) {
      marked.full = true;
      mark("world:cast-full");
    }
  };
  const marked = { first: false, full: false };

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

  /** The name tag of a stand-in (it arrives a moment after the stand-in; the real character brings its own). */
  async function tagFor(d: WorldDeskView, rig: CharacterRig): Promise<void> {
    const tag = await timed(() => makeNameTag(d));
    const lab = labels.get(d.key);
    if (gone || !lab || lab.tag || ctx.chars[d.key]?.rig !== rig) {
      tag.dispose?.();
      return;
    }
    tag.sprite.position.y = rig.height + 0.45;
    rig.object.add(tag.sprite);
    lab.tag = tag;
  }

  /** The stand-ins' name tags, one per quiet moment, once the first frame is out (a canvas each: 13 of them in the first frame's own turn were part of what it waited for). */
  async function drainTags(): Promise<void> {
    if (tagging) return;
    tagging = true;
    try {
      while (tagWait.length && !gone) {
        const key = tagWait.shift() as string;
        const c = ctx.chars[key];
        const d = ctx.state.desks.find((x) => x.key === key);
        if (c && d && !c.ready) await tagFor(d, c.rig).catch(() => undefined);
        if (tagWait.length) await breathe(60);
      }
    } finally {
      tagging = false;
    }
  }

  /** The placeholder of a desk: standing in its spot at once, its name tag arrives a moment after. */
  function standIn(d: WorldDeskView): void {
    const rig = buildPlaceholder(d);
    install(d, rig, null, false);
    if (released) void tagFor(d, rig);
    else tagWait.push(d.key);
  }

  /** The real character of a desk (a 3D model, a picture): swapped in the moment it is ready; if it never comes the placeholder stays. */
  async function buildOne(d: WorldDeskView): Promise<void> {
    try {
      const f = (await loadFactories()).find((x) => x.accepts(d));
      const rig = f ? await f.build(d, ctx) : null;
      // the desk may have changed or gone while the model loaded
      let now = ctx.state.desks.find((x) => x.key === d.key);
      if (gone || !rig || !now) {
        rig?.dispose();
        if (!rig && !gone) retryAt.set(d.key, Date.now() + RETRY_AFTER);
        return;
      }
      // the name tag is made BEFORE the swap, so the character never stands a frame without one
      const forTag = now;
      const tag = rig.labelled ? undefined : await timed(() => makeNameTag(forTag));
      now = ctx.state.desks.find((x) => x.key === d.key);
      if (gone || !now) {
        rig.dispose();
        (tag as NameTag | undefined)?.dispose?.();
        return;
      }
      retryAt.delete(d.key);
      await timed(() => install(d, rig, tag, true));
    } catch (e) {
      retryAt.set(d.key, Date.now() + RETRY_AFTER);
      console.error("character failed:", d.key, e instanceof Error ? e.message : e);
    } finally {
      building.delete(d.key);
    }
  }

  /**
   * Every desk of the snapshot has a character in the scene by the time this returns (a stand-in in its spot, synchronous, so the first frame is never an empty office; the real one if it is already there). The real ones are built after `release()`, a few at a time, each
   * swapped in the moment it is ready. A late or failed one never holds anything: it keeps its stand-in (a failed one is asked again after a while). The promise settles when the builds this call started have, or after `LOAD_TIMEOUT_MS`, whichever is first.
   */
  function sync(): Promise<void> {
    const desks = ctx.state.desks;
    const keys = new Set(desks.map((d) => d.key));
    for (const k of Object.keys(ctx.chars)) if (!keys.has(k)) remove(k);
    for (const k of retryAt.keys()) if (!keys.has(k)) retryAt.delete(k);
    for (const d of desks) if (!ctx.chars[d.key]) standIn(d);
    publish();
    return released ? pump() : Promise.resolve();
  }

  /** How far a desk's stand-in is from the middle of the default view (the nearest comes first). */
  const view = homeView(ctx.layout);
  const distance = (d: WorldDeskView): number => {
    const w = ctx.chars[d.key]?.walker;
    return w ? Math.hypot(wx(w.x) - view.x, wz(w.y) - view.z) : Infinity;
  };

  /** the promises of whoever waits for the builds that are on their way (`sync()`'s answer) */
  const waiters: (() => void)[] = [];
  const settle = (): void => {
    if (building.size === 0) for (const w of waiters.splice(0)) w();
  };
  /** Starts the builds that are due, up to `BUILD_PARALLEL` at a time (counted over the whole driver), in `buildOrder`; each one that ends gives the page a quiet moment if the work of the turn is used up (`pace.ts`) and then starts the next. */
  function launch(): void {
    if (!released || gone) return;
    const now = Date.now();
    const due = buildOrder(
      ctx.state.desks.filter((d) => !building.has(d.key) && sigs.get(d.key) !== sigOf(d) && (retryAt.get(d.key) ?? 0) <= now),
      distance,
    );
    for (const d of due) {
      if (building.size >= BUILD_PARALLEL) break;
      building.add(d.key);
      void buildOne(d)
        .then(() => breathe())
        .then(() => {
          launch();
          settle();
        });
    }
  }
  /** `launch()`, and a promise that settles when nothing is on its way, or after `LOAD_TIMEOUT_MS`. */
  function pump(): Promise<void> {
    launch();
    if (building.size === 0) return Promise.resolve();
    return new Promise<void>((res) => {
      const timer = setTimeout(res, LOAD_TIMEOUT_MS);
      waiters.push(() => {
        clearTimeout(timer);
        res();
      });
    });
  }

  /** The first frame is out: from here the real characters and the stand-ins' name tags may come. */
  function release(): void {
    if (released) return;
    released = true;
    mark("world:people-start");
    // the files come down in the order the people will be built (the owner's first), a couple at a time, while the characters are put together as each arrives
    // the files and the code that reads them are asked for together, now: the files in the order they are needed (a desk with a picture of his own needs none), the code as a chunk of its own
    warmFiles(modelNeeds(buildOrder(ctx.state.desks, distance), ctx.assets.models).map((m) => m.url));
    void loadFactories().catch(() => undefined);
    void drainTags();
    void pump().catch(() => undefined);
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
    for (const w of waiters.splice(0)) w();
    for (const k of Object.keys(ctx.chars)) remove(k);
    labels.clear();
    last.clear();
  }
  return { sync, step, dispose, release };
}
