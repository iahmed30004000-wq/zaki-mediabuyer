/**
 * The driver never leaves a desk empty and never waits for a model: a placeholder stands in the spot at once, the real character swaps in when it arrives (one by one), and a character that fails keeps its placeholder.
 */
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldDeskView, WorldSnapshot } from "@/core/world";
import { mapLayout, sectionsFor } from "@/core/world-map";
import type { CharacterFactory, CharacterRig, WorldContext } from "@/components/ui/world/types";

const h = vi.hoisted(() => ({ gates: new Map<string, (rig: unknown) => void>(), failing: new Set<string>(), built: [] as string[] }));

vi.mock("@/components/ui/world/characters/nametag", () => ({
  makeNameTag: async () => ({ sprite: new (await import("three")).Sprite(), refresh: async () => {}, dispose() {} }),
}));
vi.mock("@/components/ui/world/characters/bubble", () => ({
  makeBubble: () => ({ sprite: new THREE.Sprite(), set() {}, dispose() {} }),
}));
vi.mock("@/components/ui/world/characters/index", () => {
  const factory: CharacterFactory = {
    id: "test",
    accepts: () => true,
    build: (d) => {
      h.built.push(d.key);
      if (h.failing.has(d.key)) return Promise.resolve(null);
      return new Promise((res) => h.gates.set(d.key, res as (rig: unknown) => void));
    },
  };
  return { FACTORIES: [factory] };
});

import { createDriver } from "@/components/ui/world/characters/driver";

const desk = (key: string, o: Partial<WorldDeskView> = {}): WorldDeskView => ({ key, name: key, kind: "person", tone: 1, preset: null, avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...o });
const rigOf = (): CharacterRig => {
  const object = new THREE.Group();
  const hit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  object.add(hit);
  return { object, height: 1.7, hit, labelled: false, update() {}, dispose() {} };
};
function world(desks: WorldDeskView[]): { ctx: WorldContext; set(d: WorldDeskView[]): void } {
  const snap = (d: WorldDeskView[]): WorldSnapshot => ({ at: "", systems: [], desks: d, events: { outages: [], fixes: [], packets: [] } as unknown as WorldSnapshot["events"] });
  const ctx = {
    opts: { host: { dataset: {} } as unknown as HTMLElement, dark: false, reducedMotion: false, iconSvg: () => "" },
    scene: new THREE.Scene(),
    layout: mapLayout(sectionsFor([])),
    state: snap(desks),
    chars: {},
    hits: [],
    time: 0,
  } as unknown as WorldContext;
  return { ctx, set: (d) => (ctx.state = snap(d)) };
}

beforeEach(() => {
  h.gates.clear();
  h.failing.clear();
  h.built.length = 0;
});
afterEach(() => vi.useRealTimers());

describe("driver · placeholders and one-by-one arrival", () => {
  it("every desk has a character in the scene the moment sync is called, before any model is in", () => {
    const { ctx } = world([desk("a"), desk("b", { kind: "agent" }), desk("c", { fem: true })]);
    const d = createDriver(ctx);
    void d.sync();
    expect(Object.keys(ctx.chars).sort()).toEqual(["a", "b", "c"]);
    expect(Object.values(ctx.chars).every((c) => !c.ready)).toBe(true);
    expect(ctx.hits).toHaveLength(3);
    expect(ctx.scene.children.length).toBe(3);
    expect(ctx.opts.host.dataset.worldChars).toBe("0/3");
    // all three are being built AT ONCE (never in series)
    expect(h.built.sort()).toEqual(["a", "b", "c"]);
  });

  it("each real character swaps in when ITS model arrives; the others keep their placeholders", async () => {
    const { ctx } = world([desk("a"), desk("b"), desk("c")]);
    const d = createDriver(ctx);
    const all = d.sync();
    const ph = ctx.chars.b!.rig;
    const real = rigOf();
    h.gates.get("a")!(real);
    await vi.waitFor(() => expect(ctx.chars.a!.ready).toBe(true));
    expect(ctx.chars.a!.rig).toBe(real);
    expect(ctx.chars.b!.ready).toBe(false);
    expect(ctx.chars.b!.rig).toBe(ph);
    expect(ctx.opts.host.dataset.worldChars).toBe("1/3");
    expect(ctx.scene.children.length).toBe(3);
    h.gates.get("b")!(rigOf());
    h.gates.get("c")!(rigOf());
    await all;
    expect(ctx.opts.host.dataset.worldChars).toBe("3/3");
    expect(ctx.scene.children.length).toBe(3);
  });

  it("a character that fails (a missing file) keeps its placeholder; the others are not touched", async () => {
    h.failing.add("b");
    const { ctx } = world([desk("a"), desk("b", { kind: "agent" })]);
    const d = createDriver(ctx);
    const all = d.sync();
    h.gates.get("a")!(rigOf());
    await all;
    expect(ctx.chars.a!.ready).toBe(true);
    expect(ctx.chars.b!.ready).toBe(false);
    expect(ctx.chars.b!.rig.object.parent).toBe(ctx.scene);
    expect(ctx.opts.host.dataset.worldChars).toBe("1/2");
    // not asked again at once (every snapshot would hammer a missing file)
    h.built.length = 0;
    await d.sync();
    expect(h.built).toEqual([]);
  });

  it("a model that never answers does not hold sync for ever: it settles after the overall timeout and the placeholder stays", async () => {
    vi.useFakeTimers();
    const { ctx } = world([desk("a"), desk("b")]);
    const d = createDriver(ctx);
    let done = false;
    void d.sync().then(() => (done = true));
    // let the driver start both builds (a few microtask turns) before a gate is opened: on a loaded machine the gate may not exist yet
    for (let i = 0; i < 5 && !h.gates.get("a"); i++) await vi.advanceTimersByTimeAsync(0);
    h.gates.get("a")!(rigOf());
    await vi.advanceTimersByTimeAsync(14_000);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toBe(true);
    expect(ctx.chars.a!.ready).toBe(true);
    expect(ctx.chars.b!.ready).toBe(false);
    // …and it still swaps in if it arrives late
    h.gates.get("b")!(rigOf());
    // the swap takes a few microtask turns (the settled build, the placeholder swap): give it turns, not a fixed number of milliseconds
    for (let i = 0; i < 20 && !ctx.chars.b!.ready; i++) await vi.advanceTimersByTimeAsync(10);
    expect(ctx.chars.b!.ready).toBe(true);
  });

  it("a desk that goes is removed, one that comes gets a placeholder at once; nothing is rebuilt that did not change", async () => {
    const w = world([desk("a")]);
    const d = createDriver(w.ctx);
    const first = d.sync();
    h.gates.get("a")!(rigOf());
    await first;
    const real = w.ctx.chars.a!.rig;
    w.set([desk("a"), desk("n")]);
    h.built.length = 0;
    void d.sync();
    expect(w.ctx.chars.n!.ready).toBe(false);
    expect(h.built).toEqual(["n"]);
    expect(w.ctx.chars.a!.rig).toBe(real);
    w.set([desk("n")]);
    void d.sync();
    expect(w.ctx.chars.a).toBeUndefined();
    expect(Object.keys(w.ctx.chars)).toEqual(["n"]);
  });
});
