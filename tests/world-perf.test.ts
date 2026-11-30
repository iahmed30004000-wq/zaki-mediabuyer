/**
 * WORLD · W6 — pause when hidden, the pixel ratio cap, adaptive quality, the 2D fallback's layout, the credits line.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { MW } from "@/core/world-map";
import { noEvents, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import { QUALITY_WINDOW_MS, SLOW_FRAME_MS, STALL_MS, capRatio, initialQuality, nextQuality, ratioFor, shouldPause, type Quality } from "@/components/ui/world/modules/perf";
import { HOME_SPOTS, ROOM_SPOTS, flatMap } from "@/components/ui/world/flat/layout";
import { WORLD_CREDITS_TEXT, WorldCredits } from "@/components/ui/world/credits";
import { WorldFallback } from "@/components/ui/world/fallback";

/** feed `n` frames of `ms` each */
const feed = (q: Quality, ms: number, n: number): Quality => {
  for (let i = 0; i < n; i++) q = nextQuality(q, ms);
  return q;
};
/** frames of `ms` to fill one window */
const full = (ms: number): number => Math.ceil(QUALITY_WINDOW_MS / ms);

describe("pause", () => {
  it("draws only when the tab is open and the canvas is on the screen", () => {
    expect(shouldPause(false, true)).toBe(false);
    expect(shouldPause(true, true)).toBe(true);
    expect(shouldPause(false, false)).toBe(true);
    expect(shouldPause(true, false)).toBe(true);
  });
});

describe("pixel ratio", () => {
  it("is capped at 2 and never under 1", () => {
    expect(capRatio(3)).toBe(2);
    expect(capRatio(2)).toBe(2);
    expect(capRatio(1.5)).toBe(1.5);
    expect(capRatio(0.75)).toBe(1);
    expect(capRatio(0)).toBe(1);
    expect(capRatio(Number.NaN)).toBe(1);
  });
  it("follows the device (browser zoom) but not above what adaptive quality took away", () => {
    const q = initialQuality(3);
    expect(q.ratio).toBe(2);
    expect(ratioFor(q, 1)).toBe(1);
    const slow = feed(q, 40, full(40));
    expect(slow.ceiling).toBe(1.5);
    expect(ratioFor(slow, 3)).toBe(1.5);
  });
});

describe("adaptive quality", () => {
  it("a smooth world is left alone", () => {
    const q = feed(initialQuality(2), 16, full(16) * 3);
    expect(q.ratio).toBe(2);
    expect(q.shadows).toBe(true);
  });
  it("decides only when the ~2 s window is full", () => {
    const q = feed(initialQuality(2), 40, full(40) - 1);
    expect(q.ratio).toBe(2);
    expect(q.shadows).toBe(true);
    const d = nextQuality(q, 40);
    expect(d.ratio).toBe(1.5);
    expect(d.shadows).toBe(false);
    expect(d.sumMs).toBe(0);
    expect(d.frames).toBe(0);
  });
  it("an average over 28 ms steps the ratio down one step at a time, to 1 and no further, and the shadows go off", () => {
    let q = initialQuality(2);
    q = feed(q, SLOW_FRAME_MS + 4, full(SLOW_FRAME_MS + 4));
    expect(q.ratio).toBe(1.5);
    expect(q.shadows).toBe(false);
    q = feed(q, 40, full(40));
    expect(q.ratio).toBe(1);
    q = feed(q, 40, full(40) * 3);
    expect(q.ratio).toBe(1);
    expect(q.shadows).toBe(false);
  });
  it("exactly 28 ms is not slow", () => {
    const q = feed(initialQuality(2), SLOW_FRAME_MS, full(SLOW_FRAME_MS));
    expect(q.ratio).toBe(2);
    expect(q.shadows).toBe(true);
  });
  it("never goes back up", () => {
    let q = feed(initialQuality(2), 40, full(40));
    q = feed(q, 8, full(8) * 5);
    expect(q.ratio).toBe(1.5);
    expect(q.shadows).toBe(false);
  });
  it("one stall does not count for more than STALL_MS, and bad numbers are ignored", () => {
    let q = initialQuality(2);
    q = nextQuality(q, 5000);
    expect(q.sumMs).toBe(STALL_MS);
    expect(nextQuality(q, 0)).toBe(q);
    expect(nextQuality(q, -3)).toBe(q);
    expect(nextQuality(q, Number.NaN)).toBe(q);
    // a phone at 1× has nothing to give but the shadows
    const low = feed(initialQuality(1), 40, full(40));
    expect(low.ratio).toBe(1);
    expect(low.shadows).toBe(false);
  });
});

const sys = (key: string) => ({ key, name: `نظام ${key}`, icon: "Plug", color: "#5B7CFA", logoUrl: null });
const desk = (key: string, o: Partial<WorldDeskView> = {}): WorldDeskView => ({
  key,
  name: key,
  kind: "agent",
  tone: 1,
  preset: null,
  avatarUrl: null,
  logoUrl: null,
  fem: false,
  off: false,
  at: null,
  blocked: false,
  line: "",
  icon: null,
  ...o,
});
const world = (systems: string[], desks: WorldDeskView[], events = noEvents()): WorldSnapshot => ({ at: "2026-01-01T10:00:00.000Z", systems: systems.map(sys), desks, events });
const KEYS = ["orders", "workspace", "landing", "replies", "sheets", "drive", "telegram", "mine-1"];

describe("the flat map", () => {
  it("every room and every desk is inside the map, and a working desk is inside his room", () => {
    const desks = [
      desk("a", { at: "orders" }),
      desk("b", { at: "orders" }),
      desk("c", { at: "orders" }),
      desk("d", { at: "orders" }),
      desk("e", { at: "sheets" }),
      desk("f", { at: "mine-1", blocked: true }),
      desk("g", { at: "drive", blocked: true }),
      desk("h", { at: "drive", blocked: true }),
      desk("i", { at: "drive", blocked: true }),
      desk("j", { at: "landing", off: true }),
      ...Array.from({ length: 25 }, (_, i) => desk(`h${i}`)),
    ];
    const m = flatMap(world(KEYS, desks));
    expect(m.W).toBe(MW);
    expect(m.rooms.map((r) => r.key).sort()).toEqual([...KEYS].sort());
    for (const r of m.rooms) {
      expect(r.rect.x).toBeGreaterThanOrEqual(0);
      expect(r.rect.x + r.rect.w).toBeLessThanOrEqual(MW);
      expect(r.rect.y).toBeGreaterThanOrEqual(0);
      expect(r.rect.y + r.rect.h).toBeLessThanOrEqual(m.H);
    }
    const everyone = [...m.rooms.flatMap((r) => r.people), ...m.homePeople];
    for (const p of everyone) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(MW);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThanOrEqual(m.H);
    }
    const orders = m.rooms.find((r) => r.key === "orders")!;
    expect(orders.people).toHaveLength(ROOM_SPOTS);
    expect(orders.more).toBe(1);
    for (const p of orders.people.filter((x) => x.state === "working")) {
      expect(p.x).toBeGreaterThanOrEqual(orders.rect.x);
      expect(p.x).toBeLessThanOrEqual(orders.rect.x + orders.rect.w);
      expect(p.y).toBeGreaterThanOrEqual(orders.rect.y);
      expect(p.y).toBeLessThanOrEqual(orders.rect.y + orders.rect.h);
    }
    // a switched-off desk sits in the office, dim; the office holds as many as it has spots
    expect(m.homePeople.find((p) => p.key === "j")?.state).toBe("off");
    expect(m.homePeople).toHaveLength(HOME_SPOTS);
    const h = m.layout.home;
    for (const p of m.homePeople) {
      expect(p.x).toBeGreaterThanOrEqual(h.x);
      expect(p.x).toBeLessThanOrEqual(h.x + h.w);
      expect(p.y).toBeGreaterThan(h.y);
      expect(p.y).toBeLessThanOrEqual(h.y + h.h);
    }
  });
  it("a desk whose link is cut stands at the shut door, outside the room, and the spots do not overlap", () => {
    const desks = ["x", "y", "z"].map((k) => desk(k, { at: "drive", blocked: true }));
    const m = flatMap(world(KEYS, desks));
    const r = m.rooms.find((q) => q.key === "drive")!;
    expect(r.people.map((p) => p.state)).toEqual(["cut", "cut", "cut"]);
    expect(new Set(r.people.map((p) => p.x)).size).toBe(3);
    for (const p of r.people) expect(p.y).toBeGreaterThan(r.rect.y + r.rect.h);
  });
  it("real phases only: an outage is red with the real name, a fix is green, the rest calm", () => {
    const w = world(KEYS, [desk("a", { at: "sheets" })], {
      outages: [{ id: "o1", system: "drive", since: "2026-01-01T09:59:00.000Z", desk: null, note: null }],
      fixes: [{ id: "f1", system: "telegram", at: "2026-01-01T09:59:58.000Z", by: "a" }],
      packets: [],
    });
    const m = flatMap(w);
    const phase = (k: string) => m.rooms.find((r) => r.key === k)!.phase;
    expect(phase("drive")).toBe("outage");
    expect(phase("telegram")).toBe("fix");
    expect(phase("sheets")).toBe("working");
    expect(phase("orders")).toBe("idle");
    expect(m.outages).toEqual([{ key: "drive", name: "نظام drive" }]);
    const html = renderToStaticMarkup(createElement(WorldFallback, { world: w }));
    expect(html).toContain("انقطع الاتصال");
    expect(html).toContain("رجع شغّال");
    expect(html).not.toMatch(/<button|<table|<select|<input/);
  });
  it("an empty world is just the office, and a calm world says nothing about outages", () => {
    const m = flatMap(world([], []));
    expect(m.rooms).toEqual([]);
    expect(m.H).toBeGreaterThan(0);
    const html = renderToStaticMarkup(createElement(WorldFallback, { world: world(KEYS, []) }));
    expect(html).not.toContain("انقطع الاتصال");
  });
});

describe("the credits line", () => {
  it("is exactly the line the owner asked for", () => {
    expect(WORLD_CREDITS_TEXT).toBe("رسومات الناس: Humaaans، Pablo Stanley · شخصيات 3D: Quaternius وRobotExpressive (CC0)");
    const html = renderToStaticMarkup(createElement(WorldCredits));
    // the Latin names sit in <bdi> so the mixed line keeps its order; stripped of tags it is the same words
    expect(html.replace(/<[^>]+>/g, "")).toContain(WORLD_CREDITS_TEXT);
    expect(html).toContain("text-sm");
  });
});
