/**
 * «منفّذ بزر تأكيد» — the middle mode of a task: عارض · منفّذ بزر تأكيد · منفّذ. The site runs the reads by itself; a step that CHANGES or SENDS something (a «yellow» piece) which the site could run waits for ONE press by the owner on the site
 * even when the chain has no approval piece, and his yes lets the SITE run it. Reading is never held. An agent can neither open nor answer that gate.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSwitchTo, JOB_MODES, modeOf, runsBySite, effectiveWake, MODE_AR } from "@/core/job-mode";
import { planWorkflow, siteConfigFrom } from "@/core/step-exec";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, notices: [] as { title: string }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async (i: { title: string }) => (h.notices.push(i), { created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));

import { decideApproval, requestApproval } from "@/server/approvals";
import { adapterMissing, adapterSupports } from "@/server/piece-adapters";
import { executeWorkflow, type ExecDeps } from "@/server/step-exec";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const NOW = new Date("2026-11-30T10:00:00Z");
const saved = { ...process.env };
const post = (over: object = {}) => ({ id: "p", type: "step", label: "انشر", permission: "yellow", piece: "post", slots: { sys: "workspace", what: "تقرير", mention: "sami" }, executor: "system", assignee: "site", ...over }) as never;
const deps = (): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => [], sleep: async () => undefined, now: () => NOW, telegram: null });
const opts = { adapters: adapterSupports, missing: adapterMissing, jobAssignee: "gem" };

beforeEach(() => {
  process.env.WORKSPACE_BASE_URL = "https://ws.test";
  process.env.WORKSPACE_API_TOKEN = "x";
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.notices.length = 0;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("the mode itself", () => {
  it("three modes in this order; «عارض» is what anything unknown reads as; both executing modes run by the site and need a passed try", () => {
    expect(JOB_MODES).toEqual(["viewer", "confirm", "executor"]);
    expect(MODE_AR.confirm).toBe("منفّذ بزر تأكيد");
    expect(modeOf("confirm")).toBe("confirm");
    expect(modeOf("banana")).toBe("viewer");
    expect(modeOf(null)).toBe("viewer");
    expect([runsBySite("viewer"), runsBySite("confirm"), runsBySite("executor")]).toEqual([false, true, true]);
    expect(effectiveWake("self", "confirm")).toBe("site");
    expect(effectiveWake("self", "viewer")).toBe("self");
    const f = { tryOk: null, tryVersion: null, version: 3 };
    expect(canSwitchTo("viewer", f)).toEqual({ ok: true });
    expect(canSwitchTo("confirm", f)).toMatchObject({ ok: false });
    expect(canSwitchTo("confirm", { tryOk: true, tryVersion: 3, version: 3 })).toEqual({ ok: true });
    expect(canSwitchTo("confirm", { tryOk: true, tryVersion: 2, version: 3 })).toMatchObject({ ok: false });
  });
});

describe("the plan in «منفّذ بزر تأكيد»", () => {
  const g = (nodes: object[]) => ({ nodes: [{ id: "start", type: "trigger", label: "ب" }, ...nodes], edges: nodes.map((n, i) => ({ from: i === 0 ? "start" : (nodes[i - 1] as { id: string }).id, to: (n as { id: string }).id })) });
  it("a yellow piece the site could run is held for the owner's press; without the mode it goes to the agent as before", () => {
    const graph = g([post()]) as never;
    expect(planWorkflow(graph, siteConfigFrom({}), opts).map((p) => p.mode)).toEqual(["handoff"]);
    expect(planWorkflow(graph, siteConfigFrom({}), opts)[0]).not.toHaveProperty("confirm");
    const held = planWorkflow(graph, siteConfigFrom({}), { ...opts, confirm: { approved: new Set() } });
    expect(held[0]).toMatchObject({ mode: "handoff", confirm: true, assignee: "owner" });
  });
  it("the owner's press for that step in this run lets the site run it", () => {
    const plan = planWorkflow(g([post()]) as never, siteConfigFrom({}), { ...opts, confirm: { approved: new Set(["p"]) } });
    expect(plan[0]).toMatchObject({ mode: "site", adapter: "post" });
  });
  it("a read is never held; a step after the chain's own approval piece is not asked twice", () => {
    const read = { id: "r", type: "step", label: "اقرا", permission: "green", piece: "calc", slots: {}, executor: "system", assignee: "site" };
    expect(planWorkflow(g([read]) as never, siteConfigFrom({}), { ...opts, confirm: { approved: new Set() } })[0]).not.toHaveProperty("confirm");
    const gate = { id: "g", type: "approval", label: "موافقة", permission: "red", piece: "approve", slots: { text: "x" }, executor: "person", assignee: "owner" };
    const plan = planWorkflow(g([gate, post()]) as never, siteConfigFrom({}), { ...opts, confirm: { approved: new Set() } });
    expect(plan.map((p) => `${p.node.id}:${p.mode}${p.confirm ? ":confirm" : ""}`)).toEqual(["g:handoff", "p:site"]);
  });
  it("a yellow piece the site could NOT run anyway (a blank word, a missing key) is not turned into a press: it keeps its own stop", () => {
    const blank = post({ slots: { sys: "workspace", what: "", mention: "" } });
    const plan = planWorkflow(g([blank]) as never, siteConfigFrom({}), { ...opts, confirm: { approved: new Set() } });
    expect(plan[0]).not.toHaveProperty("confirm");
  });
});

describe("the whole chain: press, then the site runs it", () => {
  const wfOf = (mode: string) => h.db.workflow.create({ data: { ...jobRow("job", ["p"]), mode, graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, post()], edges: [{ from: "start", to: "p" }] }, executor: "claude_mcp", assigneeKey: "claude", wake: "site_run", number: 1 } });
  it("the step waits (nothing is made), the owner's yes makes the site run it, his no stops the run", async () => {
    await wfOf("confirm");
    const r = await executeWorkflow("job", { type: "user", id: "u" }, deps());
    expect(r.status).toBe("waiting");
    expect(rows(h.db.task)).toHaveLength(0);
    expect(rows(h.db.approval)).toHaveLength(1);
    expect(rows(h.db.approval)[0]).toMatchObject({ kind: "task_confirm", status: "pending" });
    await h.db.workflowRun.update({ where: { id: rows(h.db.workflowRun)[0]!.id }, data: { bag: { text: "خبر اليوم\n@sami" } } });
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "approve" }, { id: "u1", role: "OWNER" }, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "ok" });
    expect(rows(h.db.task)).toHaveLength(1);
  });
  it("a scheduled run (a «slot-…» ref, a job whose clock is the site's): the owner's yes resumes it just the same", async () => {
    await h.db.workflow.create({ data: { ...jobRow("job", ["p"]), mode: "confirm", graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, post()], edges: [{ from: "start", to: "p" }] }, executor: "claude_mcp", assigneeKey: "claude", wake: "site", number: 1 } });
    const r = await executeWorkflow("job", { type: "user", id: "u" }, deps(), { ref: "slot-2026-11-30T10" });
    expect(r.status).toBe("waiting");
    await h.db.workflowRun.update({ where: { id: rows(h.db.workflowRun)[0]!.id }, data: { bag: { text: "خبر اليوم\n@sami" } } });
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "approve" }, { id: "u1", role: "OWNER" }, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "ok" });
    expect(rows(h.db.task)).toHaveLength(1);
  });
  it("a «no» ends the run and nothing is sent", async () => {
    await wfOf("confirm");
    await executeWorkflow("job", { type: "user", id: "u" }, deps());
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "reject" }, { id: "u1", role: "OWNER" }, NOW);
    expect(rows(h.db.task)).toHaveLength(0);
    expect(rows(h.db.workflowRun)[0]!.status).not.toBe("ok");
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ endReason: "owner_skipped" });
  });
  it("in plain «منفّذ» nothing changes: no gate is opened by the site for that step", async () => {
    await wfOf("executor");
    await executeWorkflow("job", { type: "user", id: "u" }, deps()).catch(() => undefined);
    expect(rows(h.db.approval).filter((a) => a.kind === "task_confirm")).toHaveLength(0);
  });
  it("an agent can neither open a confirm gate nor take its ref first", async () => {
    await expect(requestApproval({ title: "نفّذ؟", why: "x", kind: "task_confirm" } as never, { type: "agent", id: "claude" } as never, NOW)).rejects.toThrow();
    await expect(requestApproval({ title: "نفّذ؟", why: "x", ref: "confirm:site-1:p" } as never, { type: "agent", id: "claude" } as never, NOW)).rejects.toThrow();
  });
});
