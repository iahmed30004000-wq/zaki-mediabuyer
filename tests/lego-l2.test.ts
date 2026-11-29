/**
 * LEGO · L2 — the task as a chain of pieces: the pure rules of the chain (insert · copy · change a word · switch off · the drawing it becomes and the chain it comes back as),
 * the words the owner typed, and deleting a task for good (D85): the owner's only, never while it runs, and written in the audit log.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  JobDraftSchema,
  draftGraph,
  draftToJob,
  duplicateStep,
  emptyDraft,
  graphToSteps,
  insertStep,
  moveStep,
  pieceStep,
  removeStep,
  setPiece,
  setStepOff,
  suggestName,
  validateSteps,
  verbOfPiece,
  type DraftStep,
} from "@/core/job-draft";
import { defaultSlots, pieceContext, starterCatalog, typedValues } from "@/core/pieces";
import { GraphSchema, type WfGraph } from "@/core/workflow";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audit: [] as { action: string; before?: unknown }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, detail: { before?: unknown }) => void h.audit.push({ action, before: detail?.before }) }));

import { DeleteRefused, RUNNING_REFUSAL, deleteWorkflowPermanently, purgeArchived } from "@/server/workflow-delete";
import { rememberSlotValues } from "@/server/lego";

const ctx = pieceContext({ ...starterCatalog(), actors: [{ key: "gemini", name: "Gemini", kind: "agent" }] });
const P = (key: string, over: { slots?: Record<string, string>; otherwise?: string } = {}): DraftStep => pieceStep(key, over, ctx, over.slots ? undefined : defaultSlots(key, ctx));
const read = P("read", { slots: { what: "الطلبات", sys: "orders" } });
const filter = P("filter", { slots: { cond: "set:confirmRate < 60" } });
const post = P("post", { slots: { what: "ملخص", sys: "workspace", mention: "none" } });

describe("a piece as a step", () => {
  it("is complete with the defaults of the catalog, its text the sentence it reads as", () => {
    const top = P("top");
    expect(top).toMatchObject({ verb: "do", piece: "top", slots: { n: "5", by: "التقييم" } });
    expect(top.text).toBe("اختار أقوى 5 حسب التقييم");
    expect(P("approve")).toMatchObject({ verb: "wait_me", otherwise: "وقّف" });
    expect(P("if")).toMatchObject({ verb: "decide" });
    expect(P("notify")).toMatchObject({ verb: "tell" });
    expect(verbOfPiece("wait")).toBe("do");
  });

  it("is accepted by the draft's schema, and the schema stays strict", () => {
    const d = { ...emptyDraft({ name: "x", assigneeKey: "claude" }), steps: [read, P("approve")] };
    expect(JobDraftSchema.safeParse(d).success).toBe(true);
    expect(JobDraftSchema.safeParse({ ...d, steps: [{ ...read, colour: "red" }] }).success).toBe(false);
    expect(JobDraftSchema.safeParse({ ...d, steps: [{ ...read, piece: "Read Me" }] }).success).toBe(false);
    expect(JobDraftSchema.safeParse({ ...d, steps: [{ ...read, doer: { key: "x", kind: "robot" } }] }).success).toBe(false);
  });

  it("is checked with the owner's own systems: a missing chip, a system without the capability, a system that is off", () => {
    expect(validateSteps([read], ctx).ok).toBe(true);
    const missing = validateSteps([P("read", { slots: { sys: "orders" } })], ctx);
    expect(missing).toMatchObject({ ok: false, field: "steps[0].slots" });
    expect(missing.ok === false && missing.message).toContain("ناقص");
    const wrong = validateSteps([P("post", { slots: { what: "x", sys: "orders" } })], ctx);
    expect(wrong.ok === false && wrong.message).toContain("نظام الطلبات");
    const off = pieceContext({ ...starterCatalog(), systems: starterCatalog().systems.map((s) => (s.key === "orders" ? { ...s, active: false } : s)), actors: [] });
    expect(validateSteps([read], off).ok).toBe(false);
    expect(validateSteps([{ verb: "do", text: "x", piece: "teleport", slots: {} }]).ok).toBe(false);
    // the verb must be the kind the piece is
    expect(validateSteps([{ ...read, verb: "decide" }], ctx).ok).toBe(false);
  });

  it("a legacy step is still checked as it always was (its text)", () => {
    expect(validateSteps([{ verb: "read", text: "" }]).ok).toBe(false);
    expect(validateSteps([{ verb: "read", text: "اقرا" }]).ok).toBe(true);
    // a name from a piece is the sentence; from a legacy step it is the verb and the words
    expect(suggestName([read])).toBe("اقرا الطلبات من نظام الطلبات");
    expect(suggestName([{ verb: "read", text: "المخزون" }])).toBe("اقرا المخزون");
  });
});

describe("the chain: insert, copy, change a word, switch off, move, remove", () => {
  const legacyDecide: DraftStep = { verb: "decide", text: "إذا قليل", elseGoto: 3 };

  it("a new piece lands under the selected one; a condition that pointed past it points one later", () => {
    const list = [read, legacyDecide, filter, post];
    const next = insertStep(list, 1, P("count"));
    expect(next.map((s) => s.piece ?? s.verb)).toEqual(["read", "count", "decide", "filter", "post"]);
    expect(next[2]!.elseGoto).toBe(4);
    expect(insertStep(list, 99, P("count"))).toHaveLength(5);
    expect(insertStep(list, 0, P("count"))[0]!.piece).toBe("count");
  });

  it("a copy sits right under the original, is a new step (no node id, not switched off) and a condition's copy ends the job on «no»", () => {
    const list: DraftStep[] = [{ ...read, nodeId: "s1", off: true }, { ...legacyDecide, nodeId: "s2" }, filter, post];
    const next = duplicateStep(list, 0);
    expect(next).toHaveLength(5);
    expect(next[1]).toMatchObject({ piece: "read", slots: { what: "الطلبات", sys: "orders" } });
    expect(next[1]!.nodeId).toBeUndefined();
    expect(next[1]!.off).toBeUndefined();
    expect(next[2]!.nodeId).toBe("s2");
    expect(next[2]!.elseGoto).toBe(4);
    expect(duplicateStep(next, 2)[3]!.elseGoto).toBeUndefined();
    expect(duplicateStep(list, 9)).toHaveLength(4);
    // the original list was not touched
    expect(list[0]!.slots).toEqual({ what: "الطلبات", sys: "orders" });
  });

  it("changing a word makes the sentence again; switching off and on is the flag; a doer can be chosen and cleared", () => {
    const list = [read];
    const changed = setPiece(list, 0, { slots: { what: "الشحنات", sys: "orders" } }, ctx);
    expect(changed[0]!.text).toBe("اقرا الشحنات من نظام الطلبات");
    expect(changed[0]!.slots!.what).toBe("الشحنات");
    expect(list[0]!.slots!.what).toBe("الطلبات");
    const withDoer = setPiece(changed, 0, { doer: { key: "gemini", kind: "agent" } }, ctx);
    expect(withDoer[0]!.doer).toEqual({ key: "gemini", kind: "agent" });
    expect(setPiece(withDoer, 0, { doer: null }, ctx)[0]!.doer).toBeUndefined();
    expect(setPiece([{ verb: "read", text: "x" }], 0, { slots: { a: "b" } }, ctx)[0]).toEqual({ verb: "read", text: "x" });
    expect(setStepOff(list, 0, true)[0]!.off).toBe(true);
    expect(setStepOff(setStepOff(list, 0, true), 0, false)[0]!.off).toBe(false);
  });

  it("moving and removing keep a condition's «no» on the step it meant", () => {
    const list = [read, legacyDecide, filter, post];
    expect(moveStep(list, 2, -1).map((s) => s.piece ?? s.verb)).toEqual(["read", "filter", "decide", "post"]);
    // the step it pointed at is gone: «no» ends the job; one step before it, «no» still points at the same step
    expect(removeStep(list, 3)[1]!.elseGoto).toBeUndefined();
    expect(removeStep(list, 0)[0]!.elseGoto).toBe(2);
    // «no» that would only skip nothing (it lands on the step «yes» goes to) is the same as the end
    expect(removeStep(list, 2)[1]!.elseGoto).toBeUndefined();
  });
});

describe("the chain and the drawing", () => {
  it("a chain becomes a drawing the schema accepts: the trigger, a node per piece in a line, with the piece, its words and its doer", () => {
    const list: DraftStep[] = [read, filter, { ...P("write"), doer: { key: "gemini", kind: "agent" } }, P("approve"), post];
    const g = draftGraph(list, { executor: "claude_mcp", triggerLabel: "كل يوم 09:30" });
    expect(GraphSchema.safeParse(g).success).toBe(true);
    expect(g.nodes.map((n) => n.type)).toEqual(["trigger", "step", "step", "step", "approval", "step"]);
    expect(g.nodes[1]).toMatchObject({ piece: "read", slots: { what: "الطلبات", sys: "orders" }, label: "اقرا الطلبات من نظام الطلبات", executor: "claude_mcp" });
    expect(g.nodes[3]).toMatchObject({ piece: "write", executor: "agent", assignee: "gemini" });
    expect(g.nodes[4]).toMatchObject({ piece: "approve", type: "approval", permission: "red", otherwise: "وقّف" });
    expect(g.edges).toHaveLength(5);
  });

  it("and comes back as the same chain (pieces, words, doers, the wait piece too); a clock wait with no piece still is not a line", () => {
    const list: DraftStep[] = [read, P("wait"), { ...P("write"), doer: { key: "gemini", kind: "agent" } }, post];
    const g = draftGraph(list, { executor: "claude_mcp", triggerLabel: "t" });
    const back = graphToSteps(g);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.steps.map((s) => s.piece)).toEqual(["read", "wait", "write", "post"]);
    expect(back.steps[2]!.doer).toEqual({ key: "gemini", kind: "agent" });
    expect(back.steps[0]!.slots).toEqual({ what: "الطلبات", sys: "orders" });
    const clockWait: WfGraph = { nodes: [{ id: "start", type: "trigger", label: "t" }, { id: "w", type: "wait", label: "استنّى للساعة 9" }], edges: [{ from: "start", to: "w" }] };
    expect(graphToSteps(clockWait).ok).toBe(false);
  });

  it("editing keeps what is the owner's: an unchanged piece IS its node (id, switch), a changed one keeps the id and its switch, a new one gets a free id, and the switch writes `disabled`", () => {
    const base = draftGraph([read, filter], { executor: "claude_mcp", triggerLabel: "t" });
    const disabledBase: WfGraph = { ...base, nodes: base.nodes.map((n) => (n.id === "s2" ? { ...n, disabled: true } : n)) };
    const r = graphToSteps(disabledBase);
    if (!r.ok) throw new Error("not a line");
    const steps: DraftStep[] = r.steps.map((s, i) => ({ ...s, nodeId: r.ids[i]!, off: r.off[i] }));
    const keep = (l: DraftStep[]) => ({ base: disabledBase, ids: l.map((s) => s.nodeId ?? null) });
    // nothing changed: the same drawing
    const same = draftGraph(steps, { executor: "claude_mcp", triggerLabel: "t", keep: keep(steps) });
    expect(same.nodes).toEqual(disabledBase.nodes);
    // a word changed on the first: same id, new label; the second stays switched off
    const edited = setPiece(steps, 0, { slots: { what: "الشحنات", sys: "orders" } }, ctx);
    const g2 = draftGraph(edited, { executor: "claude_mcp", triggerLabel: "t", keep: keep(edited) });
    expect(g2.nodes[1]).toMatchObject({ id: "s1", label: "اقرا الشحنات من نظام الطلبات" });
    expect(g2.nodes[2]).toMatchObject({ id: "s2", disabled: true });
    // switched on again: `disabled` is gone; a new piece takes a free id and keeps the order
    const on = insertStep(setStepOff(steps, 1, false), 1, P("count"));
    const g3 = draftGraph(on, { executor: "claude_mcp", triggerLabel: "t", keep: keep(on) });
    expect(g3.nodes.map((n) => n.id)).toEqual(["start", "s1", "s1x" in {} ? "" : g3.nodes[2]!.id, "s2"]);
    expect(g3.nodes[2]!.id).not.toBe("s1");
    expect(g3.nodes[2]!.id).not.toBe("s2");
    expect(g3.nodes[3]!.disabled).toBeUndefined();
    expect(GraphSchema.safeParse(g3).success).toBe(true);
  });

  it("a legacy drawing opens and saves exactly as before: no piece fields appear", () => {
    const legacy = draftGraph([{ verb: "read", text: "المخزون" }, { verb: "decide", text: "إذا قليل", elseGoto: 3 }, { verb: "do", text: "نفّذ" }, { verb: "tell", text: "بلّغ" }], { executor: "claude_mcp", triggerLabel: "t" });
    for (const n of legacy.nodes) {
      expect(n.piece).toBeUndefined();
      expect(n.slots).toBeUndefined();
    }
    const r = graphToSteps(legacy);
    if (!r.ok) throw new Error("not a line");
    expect(r.steps[1]!.elseGoto).toBe(3);
    const again = draftGraph(r.steps.map((s, i) => ({ ...s, nodeId: r.ids[i]! })), { executor: "claude_mcp", triggerLabel: "t", keep: { base: legacy, ids: r.ids } });
    expect(again).toEqual(legacy);
  });

  it("a new task from pieces is the job the tools already read: its permission is the strictest of its pieces, and a person's approval gate is red", () => {
    const d = { ...emptyDraft({ name: "مهمة", assigneeKey: "claude", when: { kind: "daily", time: "09:30" } }), steps: [read, P("approve", { slots: { text: "رفع الميزانية" }, otherwise: "وقّف" }), post] };
    const spec = draftToJob(d, new Date("2026-11-30T08:00:00Z"));
    expect(spec.permission).toBe("red");
    expect(spec.schedule).toBe("30 9 * * *");
    expect(spec.graph.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "approve", "post"]);
    expect(GraphSchema.safeParse(spec.graph).success).toBe(true);
  });
});

describe("the words the owner typed are remembered", () => {
  it("an open pick he typed and an object he named are offered next time; the offered ones, the closed ones and the multiple ones are not", () => {
    const typed = typedValues([
      { piece: "dedupe", slots: { against: "ورقة الحجوزات" } },
      { piece: "dedupe", slots: { against: "السجل" } },
      { piece: "read", slots: { what: "الطلبات الجديدة", sys: "orders" } },
      { piece: "name", slots: { pattern: "اسم حملة" } },
      { piece: "t_days", slots: { days: "الأحد,الخميس", hours: "09:00" } },
      { piece: "ask", slots: { actor: "sara", text: "اطلب التقرير" } },
      { piece: "read", slots: { what: "الطلبات الجديدة", sys: "orders" } },
      { slots: { what: "x" } },
    ]);
    expect(typed).toEqual([
      { piece: "dedupe", slot: "against", value: "ورقة الحجوزات" },
      { piece: "read", slot: "what", value: "الطلبات الجديدة" },
    ]);
    expect(typedValues([{ piece: "dedupe", slots: { against: "0944123456" } }])).toEqual([]);
  });

  it("saving remembers them, counts a word used again, and never fails a save", async () => {
    await rememberSlotValues({ nodes: [{ id: "a", type: "step", label: "x", piece: "dedupe", slots: { against: "ورقة الحجوزات" } }], edges: [] });
    await rememberSlotValues({ nodes: [{ id: "a", type: "step", label: "x", piece: "dedupe", slots: { against: "ورقة الحجوزات" } }], edges: [] });
    const rows = (h.db.slotValue as unknown as { rows: Record<string, any>[] }).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ piece: "dedupe", slot: "against", value: "ورقة الحجوزات" });
    await expect(rememberSlotValues({ nodes: [], edges: [] })).resolves.toBeUndefined();
  });
});

describe("deleting a task for good (D85)", () => {
  const owner = { type: "user" as const, id: "u1" };
  const rows = (t: unknown) => (t as { rows: Record<string, any>[] }).rows;

  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.audit.length = 0;
    await h.db.workflow.create({ data: jobRow("daily", ["read"], { number: 7 }) });
    await h.db.workflow.create({ data: jobRow("other", ["read"]) });
    const wf = rows(h.db.workflow).find((r) => r.key === "daily")!;
    await h.db.workflowVersion.create({ data: { workflowId: wf.id, version: 1, graph: wf.graph } });
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "r1", status: "ok", startedAt: new Date() } });
    await h.db.handoff.create({ data: { workflowKey: "daily", kind: "manual_run", title: "x", status: "open" } });
    await h.db.handoff.create({ data: { workflowKey: "other", kind: "manual_run", title: "y", status: "open" } });
  });

  it("removes the task, its versions, its runs and its requests — and only its own — and leaves the audit row with the name and the number", async () => {
    const gone = await deleteWorkflowPermanently("daily", owner);
    expect(gone).toEqual({ key: "daily", name: "مهمة daily" });
    expect(rows(h.db.workflow).map((r) => r.key)).toEqual(["other"]);
    expect(rows(h.db.workflowVersion)).toHaveLength(0);
    expect(rows(h.db.workflowRun)).toHaveLength(0);
    expect(rows(h.db.handoff).map((r) => r.workflowKey)).toEqual(["other"]);
    expect(h.audit).toEqual([{ action: "workflow.delete", before: { key: "daily", name: "مهمة daily", number: 7, archived: false } }]);
  });

  it("is refused while a run of it is going (queued, running or waiting) or a request is being carried out — and nothing is deleted", async () => {
    const wf = rows(h.db.workflow).find((r) => r.key === "daily")!;
    for (const status of ["queued", "running", "waiting"]) {
      const run = await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: `g-${status}`, status, startedAt: new Date() } });
      await expect(deleteWorkflowPermanently("daily", owner)).rejects.toThrow(RUNNING_REFUSAL);
      rows(h.db.workflowRun).splice(rows(h.db.workflowRun).indexOf(run), 1);
    }
    const claimed = rows(h.db.handoff).find((r) => r.workflowKey === "daily")!;
    claimed.status = "claimed";
    await expect(deleteWorkflowPermanently("daily", owner)).rejects.toBeInstanceOf(DeleteRefused);
    expect(rows(h.db.workflow)).toHaveLength(2);
    expect(rows(h.db.workflowRun)).toHaveLength(1);
    expect(h.audit).toHaveLength(0);
  });

  it("a task that is not there is null (the route says 404)", async () => {
    expect(await deleteWorkflowPermanently("nope", owner)).toBeNull();
  });

  it("«احذف كل المؤرشف» deletes every archived task, leaves the others and the ones that are going, and counts both", async () => {
    await h.db.workflow.create({ data: jobRow("old1", ["read"], { archivedAt: new Date() }) });
    await h.db.workflow.create({ data: jobRow("old2", ["read"], { archivedAt: new Date() }) });
    await h.db.workflow.create({ data: jobRow("busy", ["read"], { archivedAt: new Date() }) });
    const busy = rows(h.db.workflow).find((r) => r.key === "busy")!;
    await h.db.workflowRun.create({ data: { workflowId: busy.id, ref: "b1", status: "running", startedAt: new Date() } });
    const r = await purgeArchived(owner);
    expect(r).toEqual({ deleted: 2, skipped: 1 });
    expect(rows(h.db.workflow).map((x) => x.key).sort()).toEqual(["busy", "daily", "other"]);
    expect(h.audit.filter((a) => a.action === "workflow.delete")).toHaveLength(2);
  });

  it("the routes are the owner's only, and the demo deletes nothing", () => {
    const one = fs.readFileSync(path.resolve(__dirname, "../src/app/api/workflow/[key]/route.ts"), "utf8");
    const del = one.slice(one.indexOf("export async function DELETE"));
    expect(del).toContain('requireCapability("owner_only")');
    expect(del).toContain("isDemo(process.env) || caller.demo");
    expect(del).toContain("DeleteRefused");
    const purge = fs.readFileSync(path.resolve(__dirname, "../src/app/api/jobs/purge-archived/route.ts"), "utf8");
    expect(purge).toContain('requireCapability("owner_only")');
    expect(purge).toContain("isDemo(process.env) || caller.demo");
  });

  it("archiving stays as it is: the patch still archives and keeps everything", () => {
    const wf = fs.readFileSync(path.resolve(__dirname, "../src/server/workflows.ts"), "utf8");
    expect(wf).toContain("archivedAt: patch.archived ? new Date() : null");
  });
});
