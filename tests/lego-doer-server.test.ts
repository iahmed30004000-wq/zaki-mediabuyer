/**
 * LEGO · L6 on the server — where a piece goes when its doer cannot carry it out (a failure, a timeout): Claude through the handoff queue, and the owner when Claude was the doer; the owner's order of desks;
 * and the doors that carry it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { siteConfigFrom } from "@/core/step-exec";
import { moveKey, orderOfRooms } from "@/core/office";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as string[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void h.audits.push(action) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));

import { executeWorkflow, sweepTimeouts, type ExecDeps } from "@/server/step-exec";
import { DeskOrderRefused, setDeskOrder } from "@/server/office";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-11-30T10:00:00.000Z");

const failing = (): ExecDeps => ({
  cfg: siteConfigFrom({ N8N_BASE_URL: "https://n8n.example.com", N8N_WEBHOOK_SECRET: "test-secret-value", N8N_ALLOWED_PATHS: "daily-ops" }),
  fetch: (async () => new Response("boom", { status: 500 })) as typeof fetch,
  resolve: async () => ["93.184.216.34"],
  sleep: async () => undefined,
  now: () => NOW,
  telegram: null,
});
const graphOf = (extra: object) => ({ nodes: [{ id: "start", type: "trigger", label: "بداية" }, { id: "call", type: "step", label: "نداء", executor: "n8n", target: "daily-ops", permission: "green", ...extra }], edges: [{ from: "start", to: "call" }] });

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
});

describe("the default fallback of a piece that failed", () => {
  const make = async (assigneeKey: string, extra: object) => h.db.workflow.create({ data: { ...jobRow("job", ["call"]), graph: graphOf(extra), executor: "n8n", assigneeKey, number: 1 } });

  it("a piece the SITE failed goes to Claude through the queue", async () => {
    await make("site", { piece: "notify", slots: { how: "برنّة" }, assignee: "site" });
    const r = await executeWorkflow("job", owner, failing());
    expect(r.status).toBe("waiting");
    expect(rows(h.db.handoff)).toHaveLength(1);
    expect(rows(h.db.handoff)[0]).toMatchObject({ kind: "node_failed", assignee: "claude" });
  });

  it("a piece a non-Claude agent failed goes to Claude; one Claude failed goes to the owner (the last of the chain)", async () => {
    await make("gemini", { piece: "notify", slots: { how: "برنّة" }, assignee: "gemini" });
    await executeWorkflow("job", owner, failing());
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "claude" });
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    await make("claude", { piece: "notify", slots: { how: "برنّة" }, assignee: "claude" });
    await executeWorkflow("job", owner, failing());
    expect(rows(h.db.handoff)[0]).toMatchObject({ kind: "node_failed", assignee: "owner" });
  });

  it("an old step (no piece) goes where it always went: the job's own agent — nothing changed for the old tasks", async () => {
    await make("hermes", {});
    await executeWorkflow("job", owner, failing());
    expect(rows(h.db.handoff)[0]).toMatchObject({ kind: "node_failed", assignee: "hermes" });
  });

  it("a piece whose time ran out goes the same way (and only once)", async () => {
    const wf = await make("gemini", { piece: "notify", slots: { how: "برنّة" }, assignee: "gemini", timeoutS: 60 });
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "r1", status: "running", startedAt: new Date(NOW.getTime() - 3_600_000), nodeStates: { call: { status: "running", at: new Date(NOW.getTime() - 600_000).toISOString() } } } });
    // the fake table has no `include`: the run is handed back with its workflow, as the real query would
    const table = h.db.workflowRun as unknown as { findMany: (a?: unknown) => Promise<Rows> };
    const real = table.findMany.bind(table);
    table.findMany = async (a) => (await real(a)).map((r) => ({ ...r, workflow: wf }));
    expect((await sweepTimeouts(NOW)).created).toBe(1);
    expect(rows(h.db.handoff)[0]).toMatchObject({ kind: "timeout", assignee: "claude" });
    expect((await sweepTimeouts(NOW)).created).toBe(0);
  });
});

describe("the owner's order of desks", () => {
  beforeEach(async () => {
    for (const [k, n] of [["a", "أ"], ["b", "ب"], ["c", "ج"]]) await h.db.actor.create({ data: { key: k, name: n, kind: "agent", deskOrder: null } });
  });

  it("moves a key up or down and stops at the edges; the order to save is each room's desks one after the other", () => {
    expect(moveKey(["a", "b", "c"], "c", -1)).toEqual(["a", "c", "b"]);
    expect(moveKey(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveKey(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(moveKey(["a", "b", "c"], "x", 1)).toEqual(["a", "b", "c"]);
    expect(orderOfRooms([{ desks: [{ key: "b" }, { key: "a" }] }, { desks: [{ key: "c" }] }] as never)).toEqual(["b", "a", "c"]);
  });

  it("saves each desk's place, writes one audit row, and never touches who is who", async () => {
    expect(await setDeskOrder(["c", "a", "b"], owner)).toEqual({ saved: 3 });
    expect(rows(h.db.actor).map((r) => `${r.key}:${r.deskOrder}`).sort()).toEqual(["a:1", "b:2", "c:0"]);
    expect(rows(h.db.actor).map((r) => r.name).sort()).toEqual(["أ", "ب", "ج"]);
    expect(h.audits).toEqual(["team.desk_order"]);
  });

  it("a desk that is not in the directory refuses the whole order — nothing is written", async () => {
    await expect(setDeskOrder(["a", "ghost"], owner)).rejects.toBeInstanceOf(DeskOrderRefused);
    await expect(setDeskOrder([], owner)).rejects.toBeInstanceOf(DeskOrderRefused);
    expect(rows(h.db.actor).every((r) => r.deskOrder === null)).toBe(true);
  });

  it("the route is the owner's only and the demo changes nothing; the connections page shows the agents' reach", () => {
    const route = fs.readFileSync(path.resolve(__dirname, "../src/app/api/team/desk-order/route.ts"), "utf8");
    expect(route).toContain('requireCapability("owner_only")');
    expect(route).toContain("isDemo(process.env) || caller.demo");
    const page = fs.readFileSync(path.resolve(__dirname, "../src/app/(app)/settings/connections/page.tsx"), "utf8");
    expect(page).toContain("ReachPanel");
    const panel = fs.readFileSync(path.resolve(__dirname, "../src/components/settings/reach-panel.tsx"), "utf8");
    expect(panel).toContain("report_reach");
    expect(panel).not.toMatch(/token|tokenHash/i);
  });
});
