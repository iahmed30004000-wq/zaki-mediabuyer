import { describe, expect, it } from "vitest";
import { WORLD_EVENT_MAX_AGE_S } from "@/core/world";
import { systemColor } from "@/core/world-map";
import { toneOfKey } from "@/core/office";
import { deriveWorldEvents, jobFromGraph, TONE_COLOR, type WorldEventHandoff, type WorldEventInput, type WorldEventRun } from "@/core/world-events";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);
const iso = (s: number) => ago(s).toISOString();

const graph = {
  nodes: [
    { id: "start", type: "trigger", label: "بداية" },
    { id: "read", type: "step", label: "اقرا الطلبات من نظام الطلبات", piece: "read", slots: { sys: "orders", what: "الطلبات" }, timeoutS: 60 },
    { id: "rows", type: "step", label: "سجّل بالشيت", piece: "rows", slots: { sys: "sheets" }, assignee: "hermes" },
    { id: "calc", type: "step", label: "احسب", piece: "calc" },
  ],
};
const job = jobFromGraph("daily", "claude", graph);
const systems = [
  { key: "orders", name: "الطلبات" },
  { key: "sheets", name: "الشيت" },
  { key: "email", name: "الإيميل" },
];
const run = (over: Partial<WorldEventRun> = {}): WorldEventRun => ({ id: "r1", ref: "ref-1", job: "daily", status: "running", nodeStates: {}, ...over });
const hand = (over: Partial<WorldEventHandoff> = {}): WorldEventHandoff => ({ id: "h1", job: "daily", runRef: "ref-1", nodeId: "read", kind: "node_failed", status: "open", createdAt: ago(20), doneBy: null, doneAt: null, ...over });
const input = (over: Partial<WorldEventInput> = {}): WorldEventInput => ({ now: NOW, systems, jobs: [job], runs: [], handoffs: [], cut: [], ...over });

describe("jobFromGraph", () => {
  it("reads the system of a step from its sys word, and nothing for a step without one", () => {
    expect(job.nodes.map((n) => [n.id, n.system])).toEqual([["start", null], ["read", "orders"], ["rows", "sheets"], ["calc", null]]);
    expect(job.nodes.find((n) => n.id === "rows")!.assignee).toBe("hermes");
    expect(job.nodes.find((n) => n.id === "read")!.timeoutS).toBe(60);
  });
  it("is tolerant of a broken graph", () => {
    expect(jobFromGraph("x", null, null).nodes).toEqual([]);
    expect(jobFromGraph("x", null, { nodes: [null, 3, { id: 4 }, { id: "a" }] }).nodes.map((n) => n.id)).toEqual(["a"]);
  });
});

describe("outages", () => {
  it("a failed step of a live run on a system is an outage on that system", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(10), error: "x" } } })] }));
    expect(e.outages).toHaveLength(1);
    expect(e.outages[0]).toMatchObject({ id: "out:daily:ref-1:read", system: "orders", since: iso(10), desk: "claude" });
    expect(e.outages[0]!.note).toContain("اقرا الطلبات");
    expect(e.fixes).toEqual([]);
    expect(e.packets).toEqual([]);
  });

  it("persists (same id, same since) on every later poll while it lasts, and never ages out", () => {
    const states = { read: { status: "failed" as const, at: iso(3600) } };
    const a = deriveWorldEvents(input({ runs: [run({ nodeStates: states })] }));
    const b = deriveWorldEvents(input({ now: new Date(NOW.getTime() + 3 * 3000), runs: [run({ nodeStates: states })] }));
    expect(a.outages).toHaveLength(1);
    expect(b.outages).toEqual(a.outages);
  });

  it("an open handoff of a failing kind is an outage, with the older of the two moments as `since`", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "handoff", at: iso(5) } } })], handoffs: [hand({ kind: "timeout", createdAt: ago(40) })] }));
    expect(e.outages).toHaveLength(1);
    expect(e.outages[0]!.since).toBe(iso(40));
    expect(e.outages[0]!.id).toBe("out:daily:ref-1:read");
    expect(e.outages[0]!.note).toContain("تأخّرت");
  });

  it("the same id whether the failure or the handoff was seen first", () => {
    const failedOnly = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(8) } } })] }));
    const both = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(8) } } })], handoffs: [hand({ createdAt: ago(7) })] }));
    expect(both.outages[0]!.id).toBe(failedOnly.outages[0]!.id);
  });

  it("a handoff that waits with no step state yet (an old run) is still a stuck step", () => {
    const e = deriveWorldEvents(input({ handoffs: [hand({ kind: "missing_connection" })] }));
    expect(e.outages).toHaveLength(1);
    expect(e.outages[0]).toMatchObject({ system: "orders", since: iso(20) });
    expect(e.outages[0]!.note).toContain("الطلبات");
  });

  it("a step running past its own timeout is an outage; inside it, it is not", () => {
    const over = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "running", at: iso(61) } } })] }));
    expect(over.outages).toHaveLength(1);
    const inside = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "running", at: iso(30) } } })] }));
    expect(inside.outages).toEqual([]);
  });

  it("a link that is cut that a run tried to use: the guard marked the step, the note says who is cut from what, the desk is the one that found the door shut", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { rows: { status: "failed", at: iso(6), note: "مقطوع" } } })], cut: [{ actorKey: "hermes", actorName: "هيرمز", system: "sheets" }] }));
    expect(e.outages).toHaveLength(1);
    expect(e.outages[0]).toMatchObject({ system: "sheets", desk: "hermes" });
    expect(e.outages[0]!.note).toBe("هيرمز مقطوع عن الشيت — كمّلها بإيدك أو أعد الوصل");
  });

  it("a cut link nobody tried to use is not an outage (no run, no event)", () => {
    expect(deriveWorldEvents(input({ cut: [{ actorKey: "hermes", actorName: "هيرمز", system: "sheets" }] })).outages).toEqual([]);
    // a step that is only waiting its turn, or running, on a cut link is not «tried and found shut»
    const waiting = deriveWorldEvents(input({ runs: [run({ nodeStates: { rows: { status: "waiting", at: iso(6) } } })], cut: [{ actorKey: "hermes", actorName: "هيرمز", system: "sheets" }] }));
    expect(waiting.outages).toEqual([]);
  });

  it("no outage for a system without runs, and none for a system that is not a room", () => {
    expect(deriveWorldEvents(input()).outages).toEqual([]);
    expect(deriveWorldEvents(input({ runs: [run({ nodeStates: { calc: { status: "failed", at: iso(5) } } })] })).outages).toEqual([]); // a step with no system
    expect(deriveWorldEvents(input({ systems: [{ key: "email", name: "الإيميل" }], runs: [run({ nodeStates: { read: { status: "failed", at: iso(5) } } })] })).outages).toEqual([]);
  });

  it("an ended run (or one the site guessed) is not an outage", () => {
    expect(deriveWorldEvents(input({ runs: [run({ status: "failed", nodeStates: { read: { status: "failed", at: iso(5) } } })] })).outages).toEqual([]);
    expect(deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(5), inferred: true } } })] })).outages).toEqual([]);
    expect(deriveWorldEvents(input({ runs: [run({ status: "ok" })], handoffs: [hand()] })).outages).toEqual([]);
  });

  it("a handoff nobody should chase (a manual run, a cancelled one) is not an outage", () => {
    expect(deriveWorldEvents(input({ handoffs: [hand({ kind: "manual_run" })] })).outages).toEqual([]);
    expect(deriveWorldEvents(input({ handoffs: [hand({ status: "cancelled" })] })).outages).toEqual([]);
  });

  it("one outage per system: the oldest cause leads (stable when another joins), the rest are counted in the note", () => {
    const g = jobFromGraph("daily", "claude", { nodes: [{ id: "a", label: "أ", slots: { sys: "orders" } }, { id: "b", label: "ب", slots: { sys: "orders" } }] });
    const one = deriveWorldEvents(input({ jobs: [g], runs: [run({ nodeStates: { a: { status: "failed", at: iso(30) } } })] }));
    const two = deriveWorldEvents(input({ jobs: [g], runs: [run({ nodeStates: { a: { status: "failed", at: iso(30) }, b: { status: "failed", at: iso(5) } } })] }));
    expect(two.outages).toHaveLength(1);
    expect(two.outages[0]!.id).toBe(one.outages[0]!.id);
    expect(two.outages[0]!.since).toBe(iso(30));
    expect(two.outages[0]!.note).toContain("وخطوة تانية واقفة");
  });

  it("a retry (a second attempt) that fails again is a new outage id", () => {
    const a = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(30), attempt: 1 } } })] }));
    const b = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(3), attempt: 2 } } })] }));
    expect(b.outages[0]!.id).not.toBe(a.outages[0]!.id);
  });

  it("the note has no tech words and carries no error text", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(5), error: "ECONNRESET token=abc" } } })], handoffs: [hand({ kind: "needs_input" })] }));
    expect(e.outages[0]!.note).not.toMatch(/ECONNRESET|token|webhook|MCP|handoff|cron/i);
  });
});

describe("fixes", () => {
  const done = (over: Partial<WorldEventHandoff> = {}) => hand({ status: "done", doneBy: "claude", doneAt: ago(4), ...over });

  it("the outage becomes a fix when the handoff completes: the outage is gone, the fix is listed once with its own stable id", () => {
    const states = { read: { status: "failed" as const, at: iso(20) } };
    const before = deriveWorldEvents(input({ runs: [run({ nodeStates: states })], handoffs: [hand()] }));
    expect(before.outages).toHaveLength(1);
    // Claude completes it: the step moves on (running), the handoff is done
    const after = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "running", at: iso(4) } } })], handoffs: [done()] }));
    expect(after.outages).toEqual([]);
    expect(after.fixes).toEqual([{ id: "fix:h1", system: "orders", at: iso(4), by: "claude" }]);
    expect(deriveWorldEvents(input({ now: new Date(NOW.getTime() + 3000), runs: [run({ nodeStates: { read: { status: "running", at: iso(4) } } })], handoffs: [done()] })).fixes[0]!.id).toBe("fix:h1");
  });

  it("the outage ends as soon as the handoff is answered, even before the run moves the step on", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(20) } } })], handoffs: [done()] }));
    expect(e.outages).toEqual([]);
    expect(e.fixes).toHaveLength(1);
  });

  it("an old fix is dropped, and so is one the run's own end closed", () => {
    expect(deriveWorldEvents(input({ handoffs: [done({ doneAt: ago(WORLD_EVENT_MAX_AGE_S + 1) })] })).fixes).toEqual([]);
    expect(deriveWorldEvents(input({ handoffs: [done({ doneBy: "auto" })] })).fixes).toEqual([]);
    expect(deriveWorldEvents(input({ handoffs: [done({ doneAt: ago(WORLD_EVENT_MAX_AGE_S) })] })).fixes).toHaveLength(1);
  });

  it("Claude through any door is the desk claude; a manual run's answer is not a fix; a step with no system is not a fix", () => {
    expect(deriveWorldEvents(input({ handoffs: [done({ doneBy: "claude_desktop" })] })).fixes[0]!.by).toBe("claude");
    expect(deriveWorldEvents(input({ handoffs: [done({ kind: "manual_run" })] })).fixes).toEqual([]);
    expect(deriveWorldEvents(input({ handoffs: [done({ nodeId: "calc" })] })).fixes).toEqual([]);
  });
});

describe("packets", () => {
  it("a step that finished on a system is a packet, in its desk's tone colour", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "done", at: iso(5), endedAt: iso(5) } } })] }));
    expect(e.packets).toEqual([{ id: "pkt:r1:read:1", system: "orders", at: iso(5), by: "claude", color: TONE_COLOR[toneOfKey("claude") - 1] }]);
    expect(e.outages).toEqual([]);
  });

  it("a step's own doer gives the colour; the site and the owner (no desk) take the room's colour", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { rows: { status: "done", at: iso(2) } } })] }));
    expect(e.packets[0]).toMatchObject({ system: "sheets", by: "hermes", color: TONE_COLOR[toneOfKey("hermes") - 1] });
    const g = jobFromGraph("daily", "site", graph);
    const s = deriveWorldEvents(input({ jobs: [g], runs: [run({ nodeStates: { read: { status: "done", at: iso(2) } } })] }));
    expect(s.packets[0]).toMatchObject({ by: "site", color: systemColor("orders") });
  });

  it("also from a run that has just ended; an old step, a step the site guessed, and a step with no system give none", () => {
    expect(deriveWorldEvents(input({ runs: [run({ status: "ok", nodeStates: { read: { status: "done", at: iso(3) } } })] })).packets).toHaveLength(1);
    expect(deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "done", at: iso(WORLD_EVENT_MAX_AGE_S + 1) } } })] })).packets).toEqual([]);
    expect(deriveWorldEvents(input({ runs: [run({ status: "ok", nodeStates: { read: { status: "done", at: iso(3), inferred: true } } })] })).packets).toEqual([]);
    expect(deriveWorldEvents(input({ runs: [run({ nodeStates: { calc: { status: "done", at: iso(3) } } })] })).packets).toEqual([]);
  });

  it("a second try of the same step is another packet; ids are stable across polls", () => {
    const st = { read: { status: "done" as const, at: iso(5), attempt: 2 } };
    const a = deriveWorldEvents(input({ runs: [run({ nodeStates: st })] }));
    const b = deriveWorldEvents(input({ now: new Date(NOW.getTime() + 3000), runs: [run({ nodeStates: st })] }));
    expect(a.packets[0]!.id).toBe("pkt:r1:read:2");
    expect(b.packets[0]!.id).toBe(a.packets[0]!.id);
  });
});

describe("shape", () => {
  it("nothing in, nothing out", () => {
    expect(deriveWorldEvents(input())).toEqual({ outages: [], fixes: [], packets: [] });
    expect(deriveWorldEvents(input({ systems: [] }))).toEqual({ outages: [], fixes: [], packets: [] });
  });
  it("events are ordered oldest first", () => {
    const g = jobFromGraph("daily", "claude", { nodes: [{ id: "a", label: "أ", slots: { sys: "orders" } }, { id: "b", label: "ب", slots: { sys: "sheets" } }] });
    const e = deriveWorldEvents(input({ jobs: [g], runs: [run({ nodeStates: { a: { status: "done", at: iso(2) }, b: { status: "done", at: iso(9) } } })] }));
    expect(e.packets.map((p) => p.system)).toEqual(["sheets", "orders"]);
  });
});
