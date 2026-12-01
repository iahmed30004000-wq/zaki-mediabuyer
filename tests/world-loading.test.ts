import { describe, expect, it, vi } from "vitest";
import { BUILD_PARALLEL, LOAD_TIMEOUT_MS, buildOrder, loadAll, modelNeeds, roomsKey } from "@/components/ui/world/loading";
import { BOT_MODEL, OWNER_MODEL, pickModel } from "@/components/ui/world/characters/gltf/look";
import { ASSETS } from "@/components/ui/world/assets";
import { WORLD_POLL_MS } from "@/core/world";

describe("loadAll (everything at once, one overall timeout, a failure is per task)", () => {
  it("starts every task before any finishes (parallel, never in series)", async () => {
    const started: number[] = [];
    const gate: Array<() => void> = [];
    const tasks = [0, 1, 2].map((i) => () => {
      started.push(i);
      return new Promise<number>((res) => gate.push(() => res(i * 10)));
    });
    const all = loadAll(tasks, 1000);
    expect(started).toEqual([0, 1, 2]);
    gate.reverse().forEach((g) => g());
    expect(await all).toEqual([
      { ok: true, value: 0 },
      { ok: true, value: 10 },
      { ok: true, value: 20 },
    ]);
  });

  it("one failure (a rejection or a throw) loses that task only", async () => {
    const r = await loadAll<string>([() => Promise.resolve("a"), () => Promise.reject(new Error("404")), () => { throw new Error("sync"); }, () => Promise.resolve("d")], 1000);
    expect(r.map((x) => x.ok)).toEqual([true, false, false, true]);
    expect(r[1]).toMatchObject({ ok: false, reason: "failed" });
    expect(r[2]).toMatchObject({ ok: false, reason: "failed" });
    expect((r[3] as { value: string }).value).toBe("d");
  });

  it("after the timeout it keeps what loaded and reports the late one as a timeout", async () => {
    vi.useFakeTimers();
    try {
      const seen: number[] = [];
      const p = loadAll<string>([() => Promise.resolve("fast"), () => new Promise<string>(() => {}), () => new Promise<string>((res) => setTimeout(() => res("slow"), 5000))], 1000, (i) => seen.push(i));
      await vi.advanceTimersByTimeAsync(1000);
      const r = await p;
      expect(r[0]).toEqual({ ok: true, value: "fast" });
      expect(r[1]).toEqual({ ok: false, reason: "timeout" });
      expect(r[2]).toEqual({ ok: false, reason: "timeout" });
      // the one that comes in after the timeout changes nothing
      await vi.advanceTimersByTimeAsync(5000);
      expect(r[2]).toEqual({ ok: false, reason: "timeout" });
      expect(seen).toEqual([0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells each task's result the moment it settles, and resolves at once when all are done (no waiting for the timeout)", async () => {
    const seen: number[] = [];
    const t0 = Date.now();
    await loadAll([() => Promise.resolve(1), () => Promise.resolve(2)], 60_000, (i) => seen.push(i));
    expect(seen.sort()).toEqual([0, 1]);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("an empty list resolves at once", async () => {
    expect(await loadAll([], 10)).toEqual([]);
  });

  it("the overall timeout of the world is 15 s", () => {
    expect(LOAD_TIMEOUT_MS).toBe(15_000);
  });
});

describe("modelNeeds (the files the people on screen wear)", () => {
  const d = (key: string, o: Partial<{ kind: "agent" | "person" | "owner"; fem: boolean; avatarUrl: string | null }> = {}) => ({ key, kind: "person" as const, fem: false, avatarUrl: null, ...o });

  it("lists each distinct file once, however many desks wear it", () => {
    const r = modelNeeds([d("a", { kind: "agent" }), d("b", { kind: "agent" }), d("c", { kind: "agent" })], ASSETS.models);
    expect(r).toEqual([{ name: BOT_MODEL, url: "/world/models/RobotExpressive.glb" }]);
  });

  it("bots are the robot, the owner is Casual2_Male, people follow the same choice as the world", () => {
    const desks = [d("bot", { kind: "agent" }), d("me", { kind: "owner" }), d("p1", { fem: true }), d("p2"), d("p3")];
    const r = modelNeeds(desks, ASSETS.models);
    const names = r.map((x) => x.name);
    expect(names).toContain(BOT_MODEL);
    expect(names).toContain(OWNER_MODEL);
    for (const x of desks) expect(names).toContain(pickModel(x));
    expect(new Set(names).size).toBe(names.length);
  });

  it("a desk with a picture of its own needs no model", () => {
    expect(modelNeeds([d("a", { kind: "agent", avatarUrl: "/world/chars/muse.webp" })], ASSETS.models)).toEqual([]);
  });

  it("falls back to the public address when the assets list has no entry", () => {
    expect(modelNeeds([d("a", { kind: "agent" })], {})).toEqual([{ name: BOT_MODEL, url: "/world/models/RobotExpressive.glb" }]);
  });
});

describe("roomsKey (what the world is built on)", () => {
  it("changes only when the SET of system keys changes", () => {
    const a = [{ key: "meta" }, { key: "shopify" }, { key: "oms" }];
    expect(roomsKey(a)).toBe(roomsKey([{ key: "oms" }, { key: "meta" }, { key: "shopify" }]));
    expect(roomsKey(a)).not.toBe(roomsKey([...a, { key: "new" }]));
    expect(roomsKey(a)).not.toBe(roomsKey(a.slice(1)));
  });

  it("a rename, a logo or an icon is not in it", () => {
    const sys = (name: string, icon: string, logoUrl: string | null) => ({ key: "meta", name, icon, logoUrl });
    expect(roomsKey([sys("ميتا", "Megaphone", null)])).toBe(roomsKey([sys("اسم ثاني", "Zap", "/api/world/files/x")]));
  });
});

describe("the poll", () => {
  it("is 5 s", () => {
    expect(WORLD_POLL_MS).toBe(5000);
  });
});

describe("buildOrder (T2b: the order the people arrive in)", () => {
  const w = (key: string, o: Partial<Parameters<typeof buildOrder>[0][number]> = {}) => ({ key, kind: "person" as const, at: null as string | null, off: false, ...o });
  it("the owner, then the ones working in a system, then the rest, a switched-off desk last", () => {
    const r = buildOrder([w("e", { off: true }), w("d"), w("c", { at: "ads" }), w("b", { kind: "owner" }), w("a")]);
    expect(r.map((x) => x.key)).toEqual(["b", "c", "a", "d", "e"]);
  });
  it("inside a group the nearest to the camera comes first, then the key (no wobble)", () => {
    const dist = (d: { key: string }) => ({ a: 5, b: 1, c: 1 })[d.key as "a" | "b" | "c"];
    expect(buildOrder([w("a"), w("c"), w("b")], dist).map((x) => x.key)).toEqual(["b", "c", "a"]);
  });
  it("does not change the list it is given", () => {
    const list = [w("b"), w("a")];
    buildOrder(list);
    expect(list.map((x) => x.key)).toEqual(["b", "a"]);
  });
  it("builds a few at a time, not all at once", () => {
    expect(BUILD_PARALLEL).toBeGreaterThanOrEqual(1);
    expect(BUILD_PARALLEL).toBeLessThanOrEqual(2);
  });
});
