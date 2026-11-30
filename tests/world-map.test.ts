/**
 * WORLD · W1 — the map of the world: sections, the layout of rooms, the lanes and the way between doors, and who walks where (goal-driven, nobody walks without a reason).
 */
import { describe, expect, it } from "vitest";
import { HOME_H, MCOR, MRH, MSL, MW, doorPt, lanesX, mapLayout, pathTo, sectionsFor, spotIn, systemColor, wx } from "@/core/world-map";
import { newWalker, stepWalker } from "@/core/world-walk";

const keys = ["orders", "workspace", "landing", "replies", "sheets", "drive", "telegram", "mine-1", "mine-2"];

describe("the sections", () => {
  it("keeps the street's order, drops the empty sections, and puts the owner's own systems last", () => {
    const s = sectionsFor(keys);
    expect(s.map((x) => x.title)).toEqual(["أنظمتنا", "جوجل", "السوشال", "أنظمة تانية"]);
    expect(s[0]!.keys).toEqual(["orders", "workspace", "landing", "replies"]);
    expect(s[3]!.keys).toEqual(["mine-1", "mine-2"]);
    expect(sectionsFor([])).toEqual([]);
  });
  it("a colour for every system: the known brand colours, else a stable one from the key", () => {
    expect(systemColor("orders")).toBe("#F2994A");
    expect(systemColor("mine-1")).toBe(systemColor("mine-1"));
    expect(systemColor("mine-1")).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("the layout", () => {
  const L = mapLayout(sectionsFor(keys));
  it("the office on top, three rooms to a row under their section label, the lane under each row", () => {
    expect(L.home).toMatchObject({ y: 10, h: HOME_H });
    expect(L.labels.map((l) => l.title)).toEqual(["أنظمتنا", "جوجل", "السوشال", "أنظمة تانية"]);
    expect(L.rooms.orders!.y).toBe(L.labels[0]!.y + MSL);
    expect(L.rooms.landing!.y).toBe(L.rooms.orders!.y);
    expect(L.rooms.replies!.y).toBe(L.rooms.orders!.y + MRH + MCOR);
    expect(L.rooms.orders!.x).toBeLessThan(L.rooms.workspace!.x);
    expect(L.rooms.orders!.cy).toBe(L.rooms.orders!.y + MRH + MCOR / 2);
    expect(L.H).toBeGreaterThan(L.rooms["mine-2"]!.y + MRH);
  });
  it("nothing sticks out of the width of the map", () => {
    for (const r of Object.values(L.rooms)) expect(r.x + r.w).toBeLessThanOrEqual(MW);
    expect(wx(MW / 2)).toBe(0);
  });
  it("a spot inside a room, three to a row; the office holds six to a row", () => {
    const a = spotIn(L, "orders", 0);
    const b = spotIn(L, "orders", 1);
    expect(b.x).toBeGreaterThan(a.x);
    expect(a.y).toBe(L.rooms.orders!.y + MRH - 8);
    expect(spotIn(L, "home", 6).y).toBeGreaterThan(spotIn(L, "home", 0).y);
  });
});

describe("the way between doors", () => {
  const L = mapLayout(sectionsFor(keys));
  it("out of one door, along a lane, in at the other; straight when the doors are on one lane", () => {
    const p = pathTo(L, "home", "sheets", spotIn(L, "sheets", 0));
    expect(p[0]).toEqual(doorPt(L, "home"));
    expect(lanesX()).toContain(p[1]!.x);
    expect(p.at(-2)).toEqual(doorPt(L, "sheets"));
    expect(pathTo(L, "orders", "orders").length).toBe(2);
  });
});

describe("who walks where", () => {
  const L = mapLayout(sectionsFor(keys));
  const run = (w: ReturnType<typeof newWalker>, want: { at: string | null; blocked: boolean }, secs: number) => {
    for (let i = 0; i < secs * 10; i++) stepWalker(w, want, 0.1, L);
    return w;
  };
  it("nobody wanted anywhere sits where he sits", () => {
    const home = spotIn(L, "home", 0);
    const w = run(newWalker(home), { at: null, blocked: false }, 5);
    expect(w).toMatchObject({ x: home.x, y: home.y, phase: "rest", at: "home" });
  });
  it("walks to the system he works on, works there, and walks back when it ends", () => {
    const home = spotIn(L, "home", 0);
    const w = newWalker(home);
    stepWalker(w, { at: "sheets", blocked: false }, 0.1, L);
    expect(w.phase).toBe("walk");
    run(w, { at: "sheets", blocked: false }, 60);
    expect(w).toMatchObject({ phase: "work", at: "sheets" });
    const spot = spotIn(L, "sheets", 0);
    expect([w.x, w.y]).toEqual([spot.x, spot.y]);
    run(w, { at: null, blocked: false }, 60);
    expect(w).toMatchObject({ phase: "rest", at: "home", x: home.x, y: home.y });
  });
  it("a shut door: stops at the door and stays blocked until the site says otherwise", () => {
    const w = newWalker(spotIn(L, "home", 1));
    run(w, { at: "drive", blocked: true }, 60);
    const d = doorPt(L, "drive");
    expect(w).toMatchObject({ phase: "blocked", at: "drive", x: d.x, y: d.y + 2 });
    run(w, { at: "drive", blocked: true }, 10);
    expect(w.phase).toBe("blocked");
    run(w, { at: "drive", blocked: false }, 20);
    expect(w.phase).toBe("work");
  });
  it("a system the map does not have is nothing to walk to", () => {
    const home = spotIn(L, "home", 0);
    const w = run(newWalker(home), { at: "nowhere", blocked: false }, 5);
    expect(w).toMatchObject({ phase: "rest", at: "home" });
  });
  it("told to go somewhere else halfway, he goes there", () => {
    const w = newWalker(spotIn(L, "home", 0));
    run(w, { at: "telegram", blocked: false }, 3);
    expect(w.phase).toBe("walk");
    run(w, { at: "orders", blocked: false }, 90);
    expect(w).toMatchObject({ phase: "work", at: "orders" });
  });
});
