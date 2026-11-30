import { describe, expect, it } from "vitest";
import type { WorldDeskView, WorldSnapshot } from "@/core/world";
import { WORLD_FIX_SHOW_S } from "@/core/world-state";
import {
  ROW_H,
  SCREEN_STEP_S,
  SCROLL_IDLE,
  SCROLL_WORK,
  caretOn,
  frameClock,
  homeColor,
  homeMode,
  modeOf,
  mustPaint,
  officeSummary,
  outFlash,
  roomScreen,
  rowShape,
  scrollState,
  toneColor,
  workProgress,
} from "@/components/ui/world/screens/logic";

const NOW = "2026-01-01T10:00:00.000Z";
const desk = (o: Partial<WorldDeskView>): WorldDeskView => ({
  key: "d", name: "d", kind: "agent", tone: 1, preset: null, avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...o,
});
const world = (o: Partial<WorldSnapshot> = {}): WorldSnapshot => ({
  at: NOW,
  systems: [
    { key: "meta", name: "ميتا", icon: "Plug", color: "#1877F2", logoUrl: null },
    { key: "oms", name: "الطلبات", icon: "Plug", color: "#20C98A", logoUrl: null },
  ],
  desks: [],
  events: { outages: [], fixes: [], packets: [] },
  ...o,
});

describe("the painter a room picks", () => {
  it("maps every phase to one painter", () => {
    expect(modeOf("idle")).toBe("idle");
    expect(modeOf("working")).toBe("work");
    expect(modeOf("outage")).toBe("out");
    expect(modeOf("fix")).toBe("fix");
  });
  it("is idle in the room's own colour when nobody works", () => {
    expect(roomScreen(world(), "meta", "#1877F2")).toEqual({ mode: "idle", color: "#1877F2" });
  });
  it("works in the working desk's colour", () => {
    const w = world({ desks: [desk({ key: "a", tone: 4, at: "meta" })] });
    expect(roomScreen(w, "meta", "#1877F2")).toEqual({ mode: "work", color: toneColor(4) });
    expect(roomScreen(w, "oms", "#20C98A").mode).toBe("idle");
  });
  it("a blocked or switched-off desk does not make the screen work", () => {
    const w = world({ desks: [desk({ key: "a", at: "meta", blocked: true }), desk({ key: "b", at: "meta", off: true })] });
    expect(roomScreen(w, "meta", "#1877F2").mode).toBe("idle");
  });
  it("is red on an outage, even while a desk works", () => {
    const w = world({
      desks: [desk({ key: "a", at: "meta" })],
      events: { outages: [{ id: "o1", system: "meta", since: NOW, desk: "a", note: null }], fixes: [], packets: [] },
    });
    expect(roomScreen(w, "meta", "#1877F2")).toEqual({ mode: "out", color: "#1877F2" });
    expect(roomScreen(w, "oms", "#20C98A").mode).toBe("idle");
  });
  it("is green after a fix for as long as the world says, then calm again", () => {
    const fix = (secsAgo: number) => world({ events: { outages: [], fixes: [{ id: "f", system: "meta", at: new Date(Date.parse(NOW) - secsAgo * 1000).toISOString(), by: "claude" }], packets: [] } });
    expect(roomScreen(fix(1), "meta", "#1877F2").mode).toBe("fix");
    expect(roomScreen(fix(WORLD_FIX_SHOW_S + 5), "meta", "#1877F2").mode).toBe("idle");
  });
  it("falls back to the first tone for a tone out of range", () => {
    expect(toneColor(0)).toBe(toneColor(1));
    expect(toneColor(9)).toBe(toneColor(1));
    expect(toneColor(undefined)).toBe(toneColor(1));
  });
});

describe("scroll offsets", () => {
  it("is still at t = 0", () => {
    expect(scrollState("idle", 0)).toEqual({ base: 0, off: 0, row0: 0 });
  });
  it("scrolls the working screen faster than the idle one", () => {
    expect(scrollState("work", 1).base).toBe(SCROLL_WORK);
    expect(scrollState("idle", 1).base).toBe(SCROLL_IDLE);
    expect(SCROLL_WORK).toBeGreaterThan(SCROLL_IDLE * 3);
  });
  it("keeps the sub-row shift under one row and counts whole rows", () => {
    const s = scrollState("work", 2.3);
    expect(s.off).toBeGreaterThanOrEqual(0);
    expect(s.off).toBeLessThan(ROW_H);
    expect(s.row0 * ROW_H + s.off).toBeCloseTo(s.base, 6);
  });
  it("gives a row the same shape wherever it scrolls to", () => {
    expect(rowShape(17)).toEqual(rowShape(17));
    for (let i = 0; i < 200; i++) {
      const r = rowShape(i);
      expect(r.w).toBeGreaterThanOrEqual(26);
      expect(r.w).toBeLessThan(26 + 97 * 1.15);
      expect([0, 1, 2, 3]).toContain(r.tint);
    }
  });
});

describe("blink and progress", () => {
  it("flashes four times a second, and stays lit when motion is reduced", () => {
    expect(outFlash(0, false)).toBe(false);
    expect(outFlash(0.26, false)).toBe(true);
    expect(outFlash(0.51, false)).toBe(false);
    expect(outFlash(0, true)).toBe(true);
  });
  it("loops the progress bar between 0 and 1", () => {
    for (const t of [0, 1, 2.9, 40]) {
      expect(workProgress(t)).toBeGreaterThanOrEqual(0);
      expect(workProgress(t)).toBeLessThan(1);
    }
    expect(caretOn(0)).toBe(false);
    expect(caretOn(0.4)).toBe(true);
  });
});

describe("the office", () => {
  it("counts what the snapshot says and nothing else", () => {
    expect(officeSummary(world())).toEqual({ working: 0, outages: 0, rooms: 2 });
    const w = world({
      desks: [desk({ key: "a", at: "meta" }), desk({ key: "b", at: "oms" }), desk({ key: "c" }), desk({ key: "d", at: "oms", blocked: true }), desk({ key: "e", at: "oms", off: true })],
      events: { outages: [{ id: "o1", system: "meta", since: NOW, desk: null, note: null }], fixes: [], packets: [] },
    });
    expect(officeSummary(w)).toEqual({ working: 2, outages: 1, rooms: 2 });
  });
  it("the office monitors are idle until a desk works on a system", () => {
    expect(homeMode(world({ desks: [desk({ at: null })] }))).toBe("idle");
    expect(homeMode(world({ desks: [desk({ at: "meta" })] }))).toBe("work");
    expect(homeColor(world({ desks: [desk({ tone: 3, at: "meta" })] }))).toBe(toneColor(3));
    expect(homeColor(world())).toBe("#4D6BDB");
  });
});

describe("the repaint clock", () => {
  it("caps at about 12 frames a second", () => {
    let s = { acc: 0, due: false };
    let draws = 0;
    for (let i = 0; i < 60; i++) {
      s = frameClock(s.acc, 1 / 60, true);
      if (s.due) draws++;
    }
    expect(draws).toBeGreaterThanOrEqual(11);
    expect(draws).toBeLessThanOrEqual(12);
  });
  it("never bursts after a slow frame", () => {
    expect(frameClock(0, 0.5, true).due).toBe(true);
    expect(frameClock(0, 0.5, true).acc).toBeLessThan(SCREEN_STEP_S);
  });
  it("draws nothing while paused or hidden", () => {
    expect(frameClock(1, 1, false)).toEqual({ acc: 1, due: false });
  });
  it("paints once per change under reduced motion, every due frame otherwise", () => {
    expect(mustPaint(true, true, "a", "a")).toBe(false);
    expect(mustPaint(true, false, "b", "a")).toBe(true);
    expect(mustPaint(true, false, "a", undefined)).toBe(true);
    expect(mustPaint(false, true, "a", "a")).toBe(true);
    expect(mustPaint(false, false, "a", "a")).toBe(false);
    expect(mustPaint(false, false, "a", undefined)).toBe(true);
  });
});
