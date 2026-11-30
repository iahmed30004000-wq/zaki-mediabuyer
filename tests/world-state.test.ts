import { describe, expect, it } from "vitest";
import { noEvents, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import { roomPhase, WORLD_FIX_SHOW_S } from "@/core/world-state";

const desk = (over: Partial<WorldDeskView> = {}): WorldDeskView => ({ key: "d1", name: "x", kind: "agent", tone: 1, preset: null, avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...over });
const snap = (over: Partial<WorldSnapshot> = {}): WorldSnapshot => ({ at: "2026-11-30T10:00:00.000Z", systems: [], desks: [], events: noEvents(), ...over });

describe("roomPhase", () => {
  it("is idle when nobody works there", () => {
    expect(roomPhase(snap({ desks: [desk()] }), "orders").phase).toBe("idle");
  });
  it("is working while a desk is on it and not blocked", () => {
    const r = roomPhase(snap({ desks: [desk({ at: "orders" }), desk({ key: "d2", at: "orders", blocked: true }), desk({ key: "d3", at: "orders", off: true })] }), "orders");
    expect(r.phase).toBe("working");
    expect(r.workers).toEqual(["d1"]);
  });
  it("is outage while the snapshot lists one, whoever works there", () => {
    const events = { ...noEvents(), outages: [{ id: "o1", system: "orders", since: "2026-11-30T09:59:00.000Z", desk: null, note: null }] };
    const r = roomPhase(snap({ desks: [desk({ at: "orders" })], events }), "orders");
    expect(r.phase).toBe("outage");
    expect(r.outageId).toBe("o1");
    expect(roomPhase(snap({ events }), "other").phase).toBe("idle");
  });
  it("shows the fix for a few seconds, then goes calm", () => {
    const events = { ...noEvents(), fixes: [{ id: "f1", system: "orders", at: "2026-11-30T09:59:55.000Z", by: "claude" }] };
    expect(roomPhase(snap({ events }), "orders").phase).toBe("fix");
    const later = new Date(Date.parse("2026-11-30T09:59:55.000Z") + (WORLD_FIX_SHOW_S + 1) * 1000);
    expect(roomPhase(snap({ events }), "orders", later).phase).toBe("idle");
  });
});
