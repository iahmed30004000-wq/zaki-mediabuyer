/**
 * LEGO · L12 — the approval piece as a real decision: the run reaches «استنّى موافقتي», a real Approval opens (two buttons, what «رفض» does), the run waits, and the answer goes on or stops the chain as the piece says.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dryRun } from "@/core/piece-run";
import { siteConfigFrom } from "@/core/step-exec";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, notices: [] as { title: string; key?: string }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({
  createNotification: async (i: { title: string; key?: string }) => (h.notices.push(i), { created: true, id: "n" }),
  dispatchNotification: async () => ({ delivered: false, delivery: "site_only" }),
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { decideApproval } from "@/server/approvals";
import { executeWorkflow, type ExecDeps } from "@/server/step-exec";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const caller = { id: "u1", role: "OWNER" as const };
const NOW = new Date("2026-11-30T10:00:00.000Z");
const deps = (): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => [], sleep: async () => undefined, now: () => NOW, telegram: null });
const site = (id: string, piece: string, slots: Record<string, string>, type = "step") => ({ id, type, label: piece, permission: "green", piece, slots, executor: "system", assignee: "site" });
const gate = (otherwise: string) => ({ id: "g", type: "approval", label: "استنّى موافقتي على الإطلاق", permission: "red", piece: "approve", slots: { text: "الإطلاق" }, otherwise, executor: "person", assignee: "owner" });

const make = (otherwise = "وقّف") =>
  h.db.workflow.create({ data: { ...jobRow("job", ["a", "g", "c"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, site("a", "notify", { how: "بصمت" }, "notify"), gate(otherwise), site("c", "notify", { how: "برنّة" }, "notify")], edges: [{ from: "start", to: "a" }, { from: "a", to: "g" }, { from: "g", to: "c" }] }, executor: "claude_mcp", assigneeKey: "claude", wake: "site_run", number: 1 } });

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.notices.length = 0;
});

describe("the gate", () => {
  it("opens a real decision, with the run waiting on it", async () => {
    await make();
    const r = await executeWorkflow("job", owner, deps());
    expect(r).toMatchObject({ status: "waiting", handedOver: { id: "g" } });
    expect(rows(h.db.approval)).toHaveLength(1);
    expect(rows(h.db.approval)[0]).toMatchObject({ status: "pending", workflowKey: "job", nodeId: "g", runRef: r.ref, kind: "task_gate" });
    expect(rows(h.db.approval)[0]!.options).toEqual([{ key: "approve", label: "موافق" }, { key: "reject", label: "رفض" }]);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "waiting" });
    // v7 · 1-B: the run SAYS what it waits on — the owner's decision — on the step itself
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).g.status).toBe("approval");
    expect(h.notices.filter((n) => n.title.startsWith("بانتظار قرارك"))).toHaveLength(1);
    expect(rows(h.db.handoff)).toHaveLength(0);
  });

  it("«موافق» goes on: the rest of the chain runs and the run ends ok", async () => {
    await make();
    await executeWorkflow("job", owner, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "approve" }, caller, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "ok" });
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).g).toMatchObject({ status: "done", note: "المالك وافق" });
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).c.status).toBe("done");
  });

  it("«رفض» with «وقّف» stops the run and nothing after it runs", async () => {
    await make("وقّف");
    await executeWorkflow("job", owner, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "reject" }, caller, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "skipped", endReason: "owner_skipped" });
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).c).toBeUndefined();
  });

  it("«رفض» with «ذكّرني بعد ساعة» brings the same decision back after an hour", async () => {
    await make("ذكّرني بعد ساعة");
    await executeWorkflow("job", owner, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "reject" }, caller, NOW);
    expect(rows(h.db.approval)).toHaveLength(2);
    expect(rows(h.db.approval)[1]).toMatchObject({ status: "postponed", nodeId: "g" });
    expect(rows(h.db.approval)[1]!.postponedUntil.getTime()).toBe(NOW.getTime() + 3_600_000);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "waiting" });
  });

  it("«رفض» with «رجّعها لـClaude» gives it to Claude to change, and the run keeps waiting", async () => {
    await make("رجّعها لـClaude يعدّل");
    await executeWorkflow("job", owner, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "reject", note: "السعر غلط" }, caller, NOW);
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "claude", nodeId: "g", kind: "needs_input" });
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "waiting" });
  });

  it("a postponed answer changes nothing on the run", async () => {
    await make();
    await executeWorkflow("job", owner, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "postpone", until: "1h" }, caller, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "waiting" });
  });
});

describe("«جرّبها»", () => {
  it("says a decision with two buttons will open, and what «رفض» does", () => {
    const out = dryRun([gate("ذكّرني بعد ساعة") as never], {}, { names: {}, systems: [], rules: [], workflowKey: "job" });
    expect(out[0]).toMatchObject({ how: "approval", who: "المالك", ifNo: "ذكّرني بعد ساعة" });
  });
});
