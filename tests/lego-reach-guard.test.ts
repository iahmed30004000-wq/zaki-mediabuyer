/**
 * LEGO · L13 — an agent cut from the system of a piece does not take it: not by claim_handoff, not by log_run; get_jobs says so before it tries. The piece is marked and goes down the fallback chain, in Arabic.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));

import { claimHandoff } from "@/server/handoffs";
import { cutLinkFor } from "@/server/reach-guard";
import { logRun } from "@/server/workflows";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const NOW = new Date("2026-11-30T10:00:00.000Z");
const agent = { type: "agent" as const, id: "gem" };
const node = (over: object = {}) => ({ id: "a", type: "step", label: "اقرا من الشيت", permission: "green", piece: "read", slots: { sys: "sheets", what: "ورقة" }, executor: "agent", assignee: "gem", ...over });

const make = (n: object = node()) => h.db.workflow.create({ data: { ...jobRow("job", ["a"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, n], edges: [{ from: "start", to: "a" }] }, executor: "claude_mcp", assigneeKey: "gem", number: 1 } });
const handoff = (assignee: string) => h.db.handoff.create({ data: { workflowKey: "job", kind: "needs_input", title: "خذها", assignee, nodeId: "a", runRef: "r1", status: "open", createdAt: NOW } });

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  await h.db.actor.create({ data: { key: "gem", name: "جيم", kind: "agent", active: true, thinks: true } });
  await h.db.systemRow.create({ data: { key: "sheets", name: "الشيت", capabilities: ["read"], active: true } });
});
const cut = (actorKey = "gem") => h.db.actorReach.create({ data: { actorKey, system: "sheets", state: "cut", way: "tools" } });

describe("the check", () => {
  it("only an explicit «cut» counts, only for the piece's own system", async () => {
    expect(await cutLinkFor("gem", node() as never)).toBeNull();
    await cut();
    expect(await cutLinkFor("gem", node() as never)).toMatchObject({ system: "sheets", systemName: "الشيت", doerName: "جيم", fallback: "claude" });
    expect(await cutLinkFor("gem", node({ slots: {} }) as never)).toBeNull();
    expect(await cutLinkFor("other", node() as never)).toBeNull();
    expect((await cutLinkFor("claude", node() as never)) ?? null).toBeNull();
    await cut("claude");
    expect(await cutLinkFor("claude", node() as never)).toMatchObject({ fallback: "owner" });
  });
});

describe("claim_handoff", () => {
  it("is refused in Arabic, the piece is marked, and the request goes to the fallback", async () => {
    await make();
    await cut();
    const ho = await handoff("gem");
    await h.db.workflowRun.create({ data: { workflowId: rows(h.db.workflow)[0]!.id, ref: "r1", status: "queued", startedAt: NOW, nodeStates: {} } });
    await expect(claimHandoff(ho.id, "gem-token", agent, NOW, { actorKey: "gem" })).rejects.toThrow(/مقطوع عن الشيت/);
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "claude", status: "open" });
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).a).toMatchObject({ status: "failed" });
    expect(h.audits).toContain("handoff.cut_refused");
  });
  it("Claude cut too: it goes to the owner", async () => {
    await make();
    await cut("claude");
    const ho = await handoff("claude");
    await expect(claimHandoff(ho.id, "t", agent, NOW, { actorKey: "claude" })).rejects.toThrow(/المالك/);
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "owner" });
  });
  it("an agent that can reach it takes it as before", async () => {
    await make();
    const ho = await handoff("gem");
    const r = await claimHandoff(ho.id, "gem-token", agent, NOW, { actorKey: "gem" });
    expect(r.claim).toBeTruthy();
    expect(rows(h.db.handoff)[0]).toMatchObject({ status: "claimed" });
  });
});

describe("log_run", () => {
  it("refuses a piece logged running by an agent cut from its system and gives it to the fallback", async () => {
    await make();
    await cut();
    await expect(logRun({ job: "job", ref: "r9", status: "running", node: { id: "a", status: "running" } }, agent, "mcp", NOW, { actorKey: "gem" })).rejects.toThrow(/مقطوع عن الشيت/);
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "claude", nodeId: "a", runRef: "r9" });
  });
  it("a piece with no system, or an agent that can reach it, logs as before", async () => {
    await make();
    const r = await logRun({ job: "job", ref: "r1", status: "running", node: { id: "a", status: "running" } }, agent, "mcp", NOW, { actorKey: "gem" });
    expect(r.run.status).toBe("running");
  });
});
