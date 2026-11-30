/**
 * LANE W6-tests-shots — the world's contract end to end, in memory (no database, no browser): the events derived from a run,
 * folded into a snapshot, read by `roomPhase` over time; the map has a room for every system; the asset files are on disk;
 * the save path of a picture / logo accepts only the site's own addresses.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ASSETS, CHAR_PRESETS } from "@/components/ui/world/assets";
import { isWorldImage, noEvents, WORLD_EVENT_MAX_AGE_S, worldSystems, type WorldDeskView, type WorldSnapshot } from "@/core/world";
import { deriveWorldEvents, jobFromGraph, type WorldEventHandoff, type WorldEventInput, type WorldEventRun } from "@/core/world-events";
import { doorPt, mapLayout, sectionsFor, spotIn, SECTIONS } from "@/core/world-map";
import { roomPhase, WORLD_FIX_SHOW_S } from "@/core/world-state";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const ago = (s: number) => new Date(NOW.getTime() - s * 1000);
const iso = (s: number) => ago(s).toISOString();
const at = (s: number) => new Date(NOW.getTime() + s * 1000);

const SYSTEMS = [
  { key: "orders", name: "الطلبات" },
  { key: "sheets", name: "الشيت" },
  { key: "email", name: "الإيميل" },
];
const job = jobFromGraph("daily", "claude", {
  nodes: [
    { id: "start", type: "trigger", label: "بداية" },
    { id: "read", label: "اقرا الطلبات", slots: { sys: "orders" } },
    { id: "rows", label: "سجّل بالشيت", slots: { sys: "sheets" } },
  ],
});
const run = (over: Partial<WorldEventRun> = {}): WorldEventRun => ({ id: "r1", ref: "ref-1", job: "daily", status: "running", nodeStates: {}, ...over });
const hand = (over: Partial<WorldEventHandoff> = {}): WorldEventHandoff => ({ id: "h1", job: "daily", runRef: "ref-1", nodeId: "read", kind: "node_failed", status: "open", createdAt: ago(20), doneBy: null, doneAt: null, ...over });
const input = (over: Partial<WorldEventInput> = {}): WorldEventInput => ({ now: NOW, systems: SYSTEMS, jobs: [job], runs: [], handoffs: [], cut: [], ...over });

const desk = (over: Partial<WorldDeskView> = {}): WorldDeskView => ({
  key: "claude", name: "Claude", kind: "agent", tone: 1, preset: "claude", avatarUrl: null, logoUrl: null, fem: false, off: false, at: null, blocked: false, line: "", icon: null, ...over,
});
/** The snapshot the server would send: the rooms, the desks and the derived events at one moment. */
const snapshot = (events: ReturnType<typeof deriveWorldEvents>, desks: WorldDeskView[] = [], when: Date = NOW): WorldSnapshot => ({ at: when.toISOString(), systems: worldSystems(SYSTEMS), desks, events });

describe("(a) a failed step is an outage on its system", () => {
  const events = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(10), error: "x" } } })], handoffs: [hand()] }));
  const snap = snapshot(events);

  it("lists one outage, on the right system only", () => {
    expect(events.outages).toHaveLength(1);
    expect(events.outages[0]).toMatchObject({ system: "orders", since: iso(20) }); // the older of the failure (10 s) and its handoff (20 s)
    expect(roomPhase(snap, "orders").phase).toBe("outage");
    expect(roomPhase(snap, "orders").outageId).toBe(events.outages[0]!.id);
    expect(roomPhase(snap, "sheets").phase).toBe("idle");
    expect(roomPhase(snap, "email").phase).toBe("idle");
  });
});

describe("(b) the handoff completed by Claude: no outage, a fix", () => {
  const steps = { read: { status: "done" as const, at: iso(2), endedAt: iso(2) } };
  const events = deriveWorldEvents(input({ runs: [run({ nodeStates: steps })], handoffs: [hand({ status: "done", doneBy: "claude_desktop", doneAt: ago(3) })] }));

  it("shows a fix by the claude desk and no outage", () => {
    expect(events.outages).toEqual([]);
    expect(events.fixes).toEqual([{ id: "fix:h1", system: "orders", at: iso(3), by: "claude" }]);
  });
  it("a handoff the run closed on its own (`auto`) is not a fix", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: steps })], handoffs: [hand({ status: "done", doneBy: "auto", doneAt: ago(3) })] }));
    expect(e.fixes).toEqual([]);
  });
});

describe("(c) a done step is a packet", () => {
  const events = deriveWorldEvents(input({ runs: [run({ nodeStates: { rows: { status: "done", at: iso(5), endedAt: iso(4) } } })] }));
  it("flies from the system its step ran on, by the job's doer, with a colour", () => {
    expect(events.packets).toHaveLength(1);
    expect(events.packets[0]).toMatchObject({ id: "pkt:r1:rows:1", system: "sheets", at: iso(4), by: "claude" });
    expect(events.packets[0]!.color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(events.outages).toEqual([]);
  });
  it("a step the site only guessed (`inferred`) is no packet", () => {
    expect(deriveWorldEvents(input({ runs: [run({ nodeStates: { rows: { status: "done", at: iso(5), inferred: true } } })] })).packets).toEqual([]);
  });
});

describe("(d) events older than WORLD_EVENT_MAX_AGE_S are dropped", () => {
  it("packets and fixes at the edge stay, one second past it go", () => {
    const edge = WORLD_EVENT_MAX_AGE_S;
    const mk = (s: number) => deriveWorldEvents(input({
      runs: [run({ nodeStates: { rows: { status: "done", at: iso(s), endedAt: iso(s) }, read: { status: "done", at: iso(s), endedAt: iso(s) } } })],
      handoffs: [hand({ status: "done", doneBy: "claude", doneAt: ago(s) })],
    }));
    const fresh = mk(edge);
    expect(fresh.packets.length).toBeGreaterThan(0);
    expect(fresh.fixes).toHaveLength(1);
    const stale = mk(edge + 1);
    expect(stale.packets).toEqual([]);
    expect(stale.fixes).toEqual([]);
  });
  it("an outage is never aged out while it lasts", () => {
    const e = deriveWorldEvents(input({ runs: [run({ nodeStates: { read: { status: "failed", at: iso(7200) } } })] }));
    expect(e.outages).toHaveLength(1);
  });
});

describe("outage → fix → idle over time, through roomPhase", () => {
  // the same run and handoff as the server sees them at three polls: stuck, answered by Claude, then later
  const failedStep = { read: { status: "failed" as const, at: iso(10) } };
  const timeline = (when: Date) => {
    const t = (when.getTime() - NOW.getTime()) / 1000;
    // t < 0: the failure is open. At t = 0 Claude completes it, the step is done. Later polls read the same rows.
    const answered = t >= 0;
    const events = deriveWorldEvents(
      input({
        now: when,
        runs: [run({ nodeStates: answered ? { read: { status: "done", at: iso(-t - 1), endedAt: iso(-t - 1) } } : failedStep })],
        handoffs: [hand(answered ? { status: "done", doneBy: "claude_desktop", doneAt: NOW } : {})],
      }),
    );
    // while the poll happens `when`, a desk works on the room unless it is stuck
    return snapshot(events, [desk({ at: "orders" })], when);
  };

  it("goes outage, then fix for WORLD_FIX_SHOW_S, then calm", () => {
    const before = timeline(at(-6));
    expect(roomPhase(before, "orders").phase).toBe("outage");

    const justFixed = timeline(at(1));
    expect(justFixed.events.outages).toEqual([]);
    expect(roomPhase(justFixed, "orders").phase).toBe("fix");

    const inFix = timeline(at(WORLD_FIX_SHOW_S - 1));
    expect(roomPhase(inFix, "orders").phase).toBe("fix");

    const afterFix = timeline(at(WORLD_FIX_SHOW_S + 1));
    expect(afterFix.events.fixes).toHaveLength(1); // still inside the event window, but past the green show
    expect(roomPhase(afterFix, "orders").phase).toBe("working");

    const gone = timeline(at(WORLD_EVENT_MAX_AGE_S + 5));
    expect(gone.events.fixes).toEqual([]);
    expect(roomPhase(gone, "orders").phase).toBe("working");
  });

  it("with nobody at the room it ends idle", () => {
    const empty = { ...timeline(at(WORLD_FIX_SHOW_S + 1)), desks: [] };
    expect(roomPhase(empty, "orders").phase).toBe("idle");
    expect(roomPhase({ ...empty, events: noEvents() }, "sheets").phase).toBe("idle");
  });

  it("a blocked or switched-off desk does not count as working", () => {
    const s = snapshot(noEvents(), [desk({ at: "orders", blocked: true }), desk({ key: "x", at: "orders", off: true })]);
    expect(roomPhase(s, "orders")).toMatchObject({ phase: "idle", workers: [] });
  });
});

describe("the map and the assets", () => {
  const starter = SECTIONS.flatMap((s) => [...s.keys]);
  const custom = ["mine1", "mine2"];

  it("every system gets a room with a door and a spot, the starter ones and the owner's own", () => {
    const keys = [...starter, ...custom];
    const L = mapLayout(sectionsFor(keys));
    for (const k of keys) {
      expect(L.rooms[k], k).toBeDefined();
      expect(doorPt(L, k).y).toBeGreaterThan(L.rooms[k]!.y);
      const s = spotIn(L, k, 0);
      expect(Number.isFinite(s.x + s.y)).toBe(true);
    }
    expect(Object.keys(L.rooms).sort()).toEqual([...keys].sort());
    expect(L.home.cy).toBeLessThan(Math.min(...Object.values(L.rooms).map((r) => r.y)) + 40);
  });

  it("the systems of a snapshot (`worldSystems`) are all in the layout, in a single row or many", () => {
    const rows = starter.map((key) => ({ key, name: key }));
    const views = worldSystems(rows);
    const L = mapLayout(sectionsFor(views.map((v) => v.key)));
    expect(views.every((v) => !!L.rooms[v.key])).toBe(true);
    expect(views.every((v) => /^#[0-9a-f]{6}$/i.test(v.color))).toBe(true);
    expect(mapLayout([]).rooms).toEqual({});
  });

  it("every file in ASSETS exists on disk", () => {
    const all = [...Object.values(ASSETS.models), ...Object.values(ASSETS.chars)];
    expect(all.length).toBeGreaterThanOrEqual(19 + 3);
    for (const url of all) expect(existsSync(path.join(process.cwd(), "public", url)), url).toBe(true);
    expect(CHAR_PRESETS.length).toBe(Object.keys(ASSETS.chars).length);
    expect(Object.keys(ASSETS.models).length).toBeGreaterThanOrEqual(8);
  });

  it("every preset picture is itself a saveable address", () => {
    for (const p of CHAR_PRESETS) expect(isWorldImage(p.url), p.url).toBe(true);
  });
});

describe("isWorldImage (the save path of an avatar / a logo)", () => {
  it("accepts the site's own presets and uploads", () => {
    expect(isWorldImage("/world/chars/muse.webp")).toBe(true);
    expect(isWorldImage("/world/chars/dot11.webp")).toBe(true);
    expect(isWorldImage("/api/world/files/abc123.png")).toBe(true);
    expect(isWorldImage("/api/world/files/abc_12-3.webp")).toBe(true);
  });
  it("rejects outside addresses, scripts and tricks", () => {
    for (const bad of [
      "https://evil.com/a.png",
      "http://x/world/chars/muse.webp",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "//evil.com/world/chars/muse.webp",
      "/world/chars/../../etc/passwd",
      "/world/chars/..%2F..%2Fa.webp",
      "/api/world/files/../../secret.png",
      "/api/world/files/a/b.png",
      "/world/chars/muse.svg",
      "/world/chars/muse.webp?x=1",
      "/world/chars/muse.webp ",
      "/world/models/Casual_Male.glb",
      "\\world\\chars\\muse.webp",
      "/world/chars/muse.webp\n",
      "",
    ]) expect(isWorldImage(bad), JSON.stringify(bad)).toBe(false);
    for (const nope of [null, undefined, 3, {}, ["/world/chars/muse.webp"]]) expect(isWorldImage(nope)).toBe(false);
  });
});
