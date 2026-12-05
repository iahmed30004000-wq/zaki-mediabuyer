/**
 * D209 · أ + ب + د — the guard of what is missing. A task is ready when every step that is on has its words, somebody to carry it out and a way to reach its system; and the step nobody was chosen for is
 * carried out by the task's own assignee (not by the first desk, not by the site — which only does what it really runs).
 */
import { describe, expect, it } from "vitest";
import { bestActor, type DoerActor, type DoerCtx } from "@/core/doer";
import { doerOfNode, gapSteps, readyWords, stepGapLine, taskGaps } from "@/core/task-gaps";
import type { WfGraph, WfNode } from "@/core/workflow";

const agent = (key: string, over: Partial<DoerActor> = {}): DoerActor => ({ key, kind: "agent", active: true, thinks: true, deskOrder: null, ...over });
const person = (key: string): DoerActor => ({ key, kind: "person", active: true, thinks: false, deskOrder: null });
const doers = (over: Partial<DoerCtx> = {}): DoerCtx => ({ actors: [agent("claude", { deskOrder: 0 }), agent("muse", { deskOrder: 1 }), agent("hook", { thinks: false }), person("sara")], reach: [], ...over });
const names = (k: string) => ({ claude: "Claude", muse: "Muse", sara: "سارة" })[k as "claude"] ?? k;
const G = (c: Partial<Parameters<typeof taskGaps>[1]> = {}) => ({ doers: doers(), jobAssignee: "muse", names, systemName: (k: string) => (k === "meta" ? "ميتا" : k), ...c });

const trig: WfNode = { id: "start", type: "trigger", label: "كل يوم", executor: "system", permission: "green" };
const step = (id: string, over: Partial<WfNode> = {}): WfNode => ({ id, type: "step", label: id, permission: "green", executor: "claude_mcp", ...over });
const line = (...nodes: WfNode[]): WfGraph => ({ nodes: [trig, ...nodes], edges: nodes.map((n, i) => ({ from: i === 0 ? "start" : nodes[i - 1]!.id, to: n.id })) });

describe("the default doer of a step is the task's own assignee (ب)", () => {
  const readStep = { key: "read", slots: { what: "الطلبات", sys: "meta" } };
  it("a step nobody was chosen for goes to the assignee, not to the first desk", () => {
    expect(bestActor(readStep, doers())).toMatchObject({ doer: { key: "claude" }, why: "desk" });
    expect(bestActor(readStep, doers({ jobAssignee: "muse" }))).toMatchObject({ doer: { key: "muse", kind: "agent" }, why: "job" });
  });
  it("a thinking step goes to the assignee when he thinks; when he does not, the desks are asked as before", () => {
    const write = { key: "write", slots: { what: "نص", style: "x" } };
    expect(bestActor(write, doers({ jobAssignee: "muse" }))).toMatchObject({ doer: { key: "muse" }, why: "job" });
    expect(bestActor(write, doers({ jobAssignee: "hook" }))).toMatchObject({ doer: { key: "claude" }, why: "desk" });
    expect(bestActor(write, doers({ jobAssignee: "sara" }))).toMatchObject({ doer: { key: "sara", kind: "person" }, why: "job" });
  });
  it("the site still does what it really runs (a mechanical piece), and the owner's own and the named ones stand", () => {
    expect(bestActor({ key: "dedupe", slots: {} }, doers({ jobAssignee: "muse" }))).toMatchObject({ doer: { key: "site" }, why: "site" });
    expect(bestActor({ key: "approve", slots: {} }, doers({ jobAssignee: "muse" }))).toMatchObject({ doer: { key: "owner" }, why: "owner" });
    expect(bestActor({ key: "hand", slots: { actor: "sara" } }, doers({ jobAssignee: "muse" }))).toMatchObject({ doer: { key: "sara" }, why: "named" });
    expect(bestActor(readStep, doers({ jobAssignee: "muse" }), { key: "claude", kind: "agent" })).toMatchObject({ doer: { key: "claude" }, why: "named" });
  });
  it("an assignee who reported «cut» from the system still stands (the screen says so in red); one that is off, or not on the team, is not asked", () => {
    const cut = doers({ jobAssignee: "muse", reach: [{ actorKey: "muse", system: "meta", state: "cut" }] });
    expect(bestActor(readStep, cut)).toMatchObject({ doer: { key: "muse" }, why: "job" });
    expect(bestActor(readStep, doers({ jobAssignee: "ghost" }))).toMatchObject({ doer: { key: "claude" }, why: "desk" });
    expect(bestActor(readStep, doers({ jobAssignee: "muse", actors: [agent("claude", { deskOrder: 0 }), agent("muse", { active: false })] }))).toMatchObject({ doer: { key: "claude" }, why: "desk" });
  });
  it("a step written before pieces is the assignee's too (the node's own assignee first)", () => {
    expect(doerOfNode(step("free"), doers(), "muse")).toEqual({ key: "muse", kind: "agent" });
    expect(doerOfNode(step("free", { executor: "agent", assignee: "claude" }), doers(), "muse")).toEqual({ key: "claude", kind: "agent" });
    expect(doerOfNode(step("free"), doers(), null)).toBeNull();
  });
});

describe("the gaps of a task (أ)", () => {
  const filled = step("a", { piece: "read", slots: { what: "الطلبات", sys: "meta" }, label: "اقرا الطلبات من ميتا" });
  it("a task with every word, a doer and a reachable system has no gap and says «جاهزة»", () => {
    const gaps = taskGaps(line(filled), G());
    expect(gaps).toEqual([]);
    expect(readyWords(gaps)).toBe("جاهزة");
  });
  it("an empty chip is a gap that names the chip in the owner's words and says which one is empty (the screen paints it red)", () => {
    const gaps = taskGaps(line(filled, step("b", { piece: "read", slots: { sys: "meta" } })), G());
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatchObject({ id: "b", n: 2, kind: "slot", slots: ["what"] });
    expect(gaps[0]!.text).toMatch(/^ناقص: /);
    expect(readyWords(gaps)).toBe("ناقص 1");
    expect(stepGapLine(gaps, "b")).toBe(gaps[0]!.text);
    expect(stepGapLine(gaps, "a")).toBeNull();
  });
  it("a step the owner has not defined yet («ناقص: …») is a gap too", () => {
    const gaps = taskGaps(line(step("a", { label: "ناقص: حد الصفحة الضعيفة" })), G());
    expect(gaps[0]).toMatchObject({ id: "a", kind: "slot", text: "ناقص: حد الصفحة الضعيفة" });
  });
  it("a step nobody can carry out (no assignee, no desk that fits) is a gap", () => {
    const gaps = taskGaps(line(filled), G({ jobAssignee: null, doers: doers({ actors: [] }) }));
    expect(gaps).toEqual([expect.objectContaining({ id: "a", kind: "doer" })]);
  });
  it("D209 · د: the one who carries it out reported «cut» from its system → red from the save, with his name and the system's", () => {
    const gaps = taskGaps(line(filled), G({ doers: doers({ reach: [{ actorKey: "muse", system: "meta", state: "cut" }] }) }));
    expect(gaps).toEqual([expect.objectContaining({ id: "a", kind: "cut", text: "Muse مقطوع عن ميتا — اختار منفّذ تاني" })]);
    // a doer chosen on the step stands: only HE is asked about the cut
    const other = taskGaps(line({ ...filled, executor: "agent", assignee: "claude" }), G({ doers: doers({ reach: [{ actorKey: "muse", system: "meta", state: "cut" }] }) }));
    expect(other).toEqual([]);
    // «limited» and no report are not a cut
    expect(taskGaps(line(filled), G({ doers: doers({ reach: [{ actorKey: "muse", system: "meta", state: "limited" }] }) }))).toEqual([]);
  });
  it("a step that is switched off, the start and an approval do not count; two gaps on one step are one on the badge", () => {
    expect(taskGaps(line(step("b", { piece: "read", slots: {}, disabled: true })), G())).toEqual([]);
    expect(taskGaps(line(step("ap", { type: "approval", piece: "approve", slots: { text: "وافق؟" }, otherwise: "وقّف", label: "استنى موافقتي" })), G({ jobAssignee: null, doers: doers({ actors: [] }) }))).toEqual([]);
    const both = taskGaps(line(step("b", { piece: "read", slots: {} })), G({ jobAssignee: null, doers: doers({ actors: [] }) }));
    expect(both.length).toBe(2);
    expect(gapSteps(both)).toBe(1);
    expect(readyWords(both)).toBe("ناقص 1");
  });
  it("the steps are counted in the order they run", () => {
    const gaps = taskGaps(line(filled, step("b", { piece: "read", slots: {} }), step("c", { piece: "read", slots: {} })), G());
    expect(gaps.map((g) => [g.id, g.n])).toEqual([["b", 2], ["c", 3]]);
    expect(readyWords(gaps)).toBe("ناقص 2");
  });
});

describe("the systems list (ه) — whatsapp · telegram · workspace · youtube are in the catalog, in a room of the office and have an icon", () => {
  it("every starter system is placed in one section of the street and has an icon of the sprite", async () => {
    const { STARTER_SYSTEMS } = await import("@/core/pieces");
    const { SECTIONS } = await import("@/core/world-map");
    const { SYS_ICON } = await import("@/lego/tasks/icons");
    const placed = new Set(SECTIONS.flatMap((s) => s.keys));
    for (const k of ["whatsapp", "telegram", "workspace", "youtube"]) {
      expect(STARTER_SYSTEMS.some((s) => s.key === k), `catalog ${k}`).toBe(true);
      expect(placed.has(k), `room ${k}`).toBe(true);
      expect(SYS_ICON[k], `icon ${k}`).toBeTruthy();
    }
    for (const s of STARTER_SYSTEMS) expect(placed.has(s.key), `${s.key} has a room`).toBe(true);
  });
});

describe("the proof of a step (ج)", () => {
  it("a node done with a proof keeps it (cut at 300), and a later «done» line without one does not wipe it", async () => {
    const { mergeNodeStates } = await import("@/core/workflow");
    const a = mergeNodeStates({}, [{ id: "s1", status: "done", proof: "x".repeat(400) }], "2026-12-05T10:00:00.000Z");
    expect(a.s1!.proof).toHaveLength(300);
    const b = mergeNodeStates(a, [{ id: "s1", status: "done" }], "2026-12-05T10:01:00.000Z");
    expect(b.s1!.proof).toHaveLength(300);
    const c = mergeNodeStates({}, [{ id: "s2", status: "done" }], "2026-12-05T10:00:00.000Z");
    expect(c.s2!.proof).toBeUndefined();
  });
  it("green only with a proof or a note; what the site guessed or what came with nothing is grey «ما وصل تأكيد»", async () => {
    const { isConfirmed, isUnconfirmed, stepLamp, NOT_CONFIRMED } = await import("@/core/run-state");
    const at = "2026-12-05T10:00:00.000Z";
    expect(isConfirmed({ status: "done", at, proof: "https://x/1" })).toBe(true);
    expect(isConfirmed({ status: "done", at, note: "قريت 12" })).toBe(true);
    expect(isUnconfirmed({ status: "done", at })).toBe(true);
    expect(isUnconfirmed({ status: "done", at, inferred: true, proof: "x" })).toBe(true);
    expect(isUnconfirmed({ status: "failed", at })).toBe(false);
    expect(stepLamp({ status: "done", at })).toBe("off");
    expect(NOT_CONFIRMED).toBe("ما وصل تأكيد");
  });
});
