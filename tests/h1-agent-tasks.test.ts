/**
 * v7 · H1 (D261) — the media buyer as the hub, first step: an agent reads and moves only what is its own, says «بلّشت» / «خلصت» with a proof. All of it OFF until the owner's switch (`hub.agents`) is on:
 * off = the tools answer exactly as before. Pins the hole this closes (`list_tasks`, `get_approvals`, `update_task` and `ack_approval` used to serve any token anything).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleRpc } from "@/core/mcp-rpc";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", async (orig) => ({ ...(await orig<typeof import("@/server/audit")>()), audit: async () => undefined }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => ({ id: "owner", role: "OWNER", demo: false }),
}));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({}), dispatchNotification: async () => ({}) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test" }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));

import { DEFAULT_HUB_AGENTS, approvalIsMine, hubAgentsOf, stampFor, taskIsMine } from "@/core/hub-agents";
import { TOOLS, type McpCtx } from "@/server/mcp/tools";
import { GET, PUT } from "@/app/api/hub-agents/route";

type Rows = Record<string, any>[];
const rows = (t: unknown): Rows => (t as { rows: Rows }).rows;
const INFO = { name: "t", version: "1" };
const ctxOf = (actorKey: string | null): McpCtx => ({ tokenId: "t1", tokenName: actorKey ?? "old", actor: { type: "agent", id: `mcp:${actorKey ?? "old"}` }, actorKey });
let n = 0;
const call = async (ctx: McpCtx, name: string, args: unknown) => {
  const r = (await handleRpc({ jsonrpc: "2.0", id: ++n, method: "tools/call", params: { name, arguments: args } }, TOOLS, ctx, INFO)).body as { result: { content: { text: string }[]; structuredContent?: any; isError?: boolean } };
  return { text: r.result.content[0]!.text, data: r.result.structuredContent, isError: !!r.result.isError };
};
const NOW = new Date("2026-12-14T09:00:00Z");

describe("pure: whose is it", () => {
  it("the switch is off unless the owner turned it on", () => {
    expect(hubAgentsOf(null)).toEqual(DEFAULT_HUB_AGENTS);
    expect(hubAgentsOf({ on: "yes" })).toEqual({ on: false, since: null });
    expect(hubAgentsOf({ on: true })).toEqual({ on: true, since: null });
    expect(hubAgentsOf({ on: true, since: "2026-12-14T10:00:00Z" })).toEqual({ on: true, since: "2026-12-14T10:00:00.000Z" });
  });
  it("a task is the agent's when assigned to it (Claude covers every Claude, an old token is Claude); an unassigned task is nobody's", () => {
    expect(taskIsMine("hermes", { assignee: "hermes" })).toBe(true);
    expect(taskIsMine("hermes", { assignee: "muse" })).toBe(false);
    expect(taskIsMine("hermes", { assignee: null })).toBe(false);
    expect(taskIsMine(null, { assignee: "claude" })).toBe(true);
    expect(taskIsMine(null, { assignee: "hermes" })).toBe(false);
  });
  it("a decision is the agent's when its token asked it, or it hangs on its task; one with neither is no token's", () => {
    expect(approvalIsMine("muse", { requestedBy: "muse", workflowAssignee: null })).toBe(true);
    expect(approvalIsMine("muse", { requestedBy: "hermes", workflowAssignee: "muse" })).toBe(false);
    expect(approvalIsMine("muse", { requestedBy: null, workflowAssignee: "muse" })).toBe(true);
    expect(approvalIsMine("muse", { requestedBy: null, workflowAssignee: null })).toBe(false);
  });
  it("«بلّشت» is stamped once; «خلصت» needs a proof and stamps the end (and a start nobody said)", () => {
    const fresh = { status: "new", startedAt: null };
    expect(stampFor(fresh, { status: "doing" }, "hermes", NOW)).toEqual({ ok: true, data: { startedAt: NOW, startedBy: "hermes" } });
    const early = new Date("2026-12-14T07:00:00Z");
    expect(stampFor({ status: "new", startedAt: early }, { status: "doing" }, "hermes", NOW)).toEqual({ ok: true, data: {} });
    expect(stampFor(fresh, { status: "done" }, "hermes", NOW)).toMatchObject({ ok: false });
    expect(stampFor(fresh, { status: "done", proof: "   " }, "hermes", NOW)).toMatchObject({ ok: false });
    expect(stampFor(fresh, { status: "done", proof: "انكتبت 4 هوكات بالمجلد" }, null, NOW)).toEqual({ ok: true, data: { doneAt: NOW, proof: "انكتبت 4 هوكات بالمجلد", startedAt: NOW, startedBy: "claude" } });
    expect(stampFor({ status: "doing", startedAt: early }, { status: "done", proof: "تم" }, "x", NOW)).toEqual({ ok: true, data: { doneAt: NOW, proof: "تم" } });
    expect(stampFor(fresh, { status: "stalled", proof: "ليش" }, "x", NOW)).toMatchObject({ ok: false });
  });
});

describe("the tools, switch off: nothing changes", () => {
  beforeEach(() => seed(false));
  it("any token still reads every task and every decision, and moves any task", async () => {
    expect((await call(ctxOf("hermes"), "list_tasks", {})).data.tasks).toHaveLength(3);
    expect((await call(ctxOf("hermes"), "get_approvals", { status: ["pending"] })).data.approvals).toHaveLength(2);
    expect((await call(ctxOf("hermes"), "update_task", { id: "t-muse", status: "doing" })).isError).toBe(false);
    expect(rows(h.db.task).find((t) => t.id === "t-muse")!.startedAt).toBeNull();
  });
  it("a proof is refused with a sentence (the feature is off), nothing is written", async () => {
    const r = await call(ctxOf("hermes"), "update_task", { id: "t-hermes", status: "done", proof: "تم" });
    expect(r.isError).toBe(true);
    expect(rows(h.db.task).find((t) => t.id === "t-hermes")!.status).toBe("new");
  });
});

describe("the tools, switch on: each token sees and moves its own", () => {
  beforeEach(() => seed(true));
  it("list_tasks returns only the tasks assigned to the token (an old token is Claude)", async () => {
    expect((await call(ctxOf("hermes"), "list_tasks", {})).data.tasks.map((t: any) => t.id)).toEqual(["t-hermes"]);
    expect((await call(ctxOf("muse"), "list_tasks", { assignee: "hermes" })).data.tasks.map((t: any) => t.id)).toEqual(["t-muse"]);
    expect((await call(ctxOf(null), "list_tasks", {})).data.tasks.map((t: any) => t.id)).toEqual(["t-claude"]);
  });
  it("get_approvals returns only the decisions its token asked or that hang on its task; ids of another's are not served", async () => {
    expect((await call(ctxOf("hermes"), "get_approvals", { status: ["pending"] })).data.approvals.map((x: any) => x.id)).toEqual(["a-hermes"]);
    expect((await call(ctxOf("muse"), "get_approvals", { ids: ["a-hermes"] })).data.approvals).toEqual([]);
    expect((await call(ctxOf("muse"), "get_approvals", { status: ["pending"] })).data.approvals.map((x: any) => x.id)).toEqual(["a-muse-task"]);
  });
  it("ack_approval refuses another agent's decision", async () => {
    rows(h.db.approval).find((a) => a.id === "a-hermes")!.status = "approved";
    expect((await call(ctxOf("muse"), "ack_approval", { id: "a-hermes" })).isError).toBe(true);
    expect(rows(h.db.approval).find((a) => a.id === "a-hermes")!.actedAt).toBeNull();
    expect((await call(ctxOf("hermes"), "ack_approval", { id: "a-hermes" })).isError).toBe(false);
  });
  it("update_task refuses a task that is not the token's, and a change of its assignee or executor", async () => {
    const other = await call(ctxOf("hermes"), "update_task", { id: "t-muse", status: "doing" });
    expect(other.isError).toBe(true);
    expect(rows(h.db.task).find((t) => t.id === "t-muse")!.status).toBe("new");
    expect((await call(ctxOf("hermes"), "update_task", { id: "t-hermes", assignee: "muse" })).isError).toBe(true);
    expect((await call(ctxOf("hermes"), "update_task", { id: "t-hermes", executor: "n8n" })).isError).toBe(true);
    expect((await call(ctxOf("hermes"), "update_task", { id: "nope", status: "doing" })).isError).toBe(true);
    expect(rows(h.db.task).find((t) => t.id === "t-hermes")!.assignee).toBe("hermes");
  });
  it("«بلّشت» then «خلصت» with a proof: stamped with who and when; «خلصت» without a proof, or a private proof, is refused", async () => {
    const me = ctxOf("hermes");
    expect((await call(me, "update_task", { id: "t-hermes", status: "doing" })).isError).toBe(false);
    const row = () => rows(h.db.task).find((t) => t.id === "t-hermes")!;
    expect(row().startedBy).toBe("hermes");
    expect(row().startedAt).toBeInstanceOf(Date);
    const started = row().startedAt;
    expect((await call(me, "update_task", { id: "t-hermes", status: "done" })).isError).toBe(true);
    expect(row().status).toBe("doing");
    expect((await call(me, "update_task", { id: "t-hermes", status: "done", proof: "الزبون 0791234567 استلم" })).isError).toBe(true);
    expect(row().status).toBe("doing");
    expect((await call(me, "update_task", { id: "t-hermes", status: "done", proof: "انكتبت 4 هوكات ونزلت بالمجلد" })).isError).toBe(false);
    expect(row()).toMatchObject({ status: "done", proof: "انكتبت 4 هوكات ونزلت بالمجلد", startedBy: "hermes" });
    expect(row().startedAt).toBe(started);
    expect(row().doneAt).toBeInstanceOf(Date);
  });
  it("the limit applies to the agent's own rows: other agents' newer rows never push them out", async () => {
    const now = new Date();
    for (let i = 0; i < 350; i++) rows(h.db.task).push({ id: `x${i}`, title: "x", note: null, status: "new", assignee: "muse", executor: null, dueAt: null, priority: "normal", board: "main", linkType: null, linkId: null, source: "ui", archivedAt: null, countries: [], startedAt: null, startedBy: null, doneAt: null, proof: null, createdAt: new Date(now.getTime() + i), updatedAt: now });
    expect((await call(ctxOf("hermes"), "list_tasks", {})).data.tasks.map((t: any) => t.id)).toEqual(["t-hermes"]);
    for (let i = 0; i < 60; i++) rows(h.db.approval).push({ id: `ax${i}`, ref: null, title: "x", why: "w", analysis: null, numbers: [], options: [], amount: null, urgency: "orange", status: "pending", source: "mcp", workflowKey: null, requestedBy: "muse", kind: null, expiresAt: null, postponedUntil: null, chosenOption: null, decisionNote: null, decidedBy: null, decidedAt: null, wakeOwner: false, notifiedAt: null, runRef: null, nodeId: null, actedAt: null, createdAt: new Date(now.getTime() + 1000 + i), updatedAt: now });
    expect((await call(ctxOf("hermes"), "get_approvals", { status: ["pending"] })).data.approvals.map((x: any) => x.id)).toEqual(["a-hermes"]);
  });
  it("create_task: only for itself, never already done; an unnamed assignee becomes the token's", async () => {
    expect((await call(ctxOf("hermes"), "create_task", { title: "هوك جديد", assignee: "muse" })).isError).toBe(true);
    expect((await call(ctxOf("hermes"), "create_task", { title: "هوك جديد", status: "done" })).isError).toBe(true);
    const ok = await call(ctxOf("hermes"), "create_task", { title: "هوك جديد" });
    expect(ok.isError).toBe(false);
    expect(ok.data.task.assignee).toBe("hermes");
  });
  it("get_handoffs refuses another agent's queue; request_approval does not serve back another's ref", async () => {
    expect((await call(ctxOf("hermes"), "get_handoffs", { assignee: "muse" })).isError).toBe(true);
    expect((await call(ctxOf("hermes"), "get_handoffs", { assignee: "hermes" })).isError).toBe(false);
    rows(h.db.approval).find((a) => a.id === "a-hermes")!.ref = "r-1";
    const r = await call(ctxOf("muse"), "request_approval", { title: "قرار", why: "ليش", urgency: "yellow", ref: "r-1" });
    expect(r.isError).toBe(true);
    expect(r.text).not.toContain("قرار هيرمز");
  });
  it("a task moved away from done is open again: no end, no proof; «خلصت» again replaces the proof", async () => {
    const me = ctxOf("hermes");
    const row = () => rows(h.db.task).find((t) => t.id === "t-hermes")!;
    await call(me, "update_task", { id: "t-hermes", status: "done", proof: "أول إثبات" });
    expect(await call(me, "update_task", { id: "t-hermes", status: "done", proof: "إثبات مصحّح" })).toMatchObject({ isError: false });
    expect(row().proof).toBe("إثبات مصحّح");
    await call(me, "update_task", { id: "t-hermes", status: "doing" });
    expect(row()).toMatchObject({ status: "doing", doneAt: null, proof: null });
  });
  it("a Claude-kind token reads every claude-* assignee and nobody else's", async () => {
    rows(h.db.task).push({ ...rows(h.db.task)[0]!, id: "t-claude-laptop", assignee: "claude-laptop" });
    expect((await call(ctxOf("claude-desktop"), "list_tasks", {})).data.tasks.map((t: any) => t.id).sort()).toEqual(["t-claude", "t-claude-laptop"]);
  });
  it("request_approval stores who asked (the token's key)", async () => {
    const r = await call(ctxOf("muse"), "request_approval", { title: "قرار ميوز", why: "ليش", urgency: "yellow" });
    expect(r.isError).toBe(false);
    expect(rows(h.db.approval).find((x) => x.title === "قرار ميوز")!.requestedBy).toBe("muse");
  });
  it("the REST queue door and the tool share one rule (source guard)", () => {
    expect(readFileSync("src/app/api/v1/handoffs/route.ts", "utf8")).toContain("isForeignQueue(actorKey");
    expect(readFileSync("src/server/mcp/tools.ts", "utf8")).toContain("isForeignQueue(ctx.actorKey");
  });
  it("request_approval writes who asked (the source guard: the tool passes the token's key)", () => {
    expect(readFileSync("src/server/mcp/tools.ts", "utf8")).toContain('{ requestedBy: ctx.actorKey ?? "claude" }');
    expect(readFileSync("src/server/approvals.ts", "utf8")).toContain("requestedBy: opts.requestedBy ?? null");
  });
});

describe("the owner's switch", () => {
  beforeEach(() => {
    for (const k of Object.keys(h.settings)) delete h.settings[k];
  });
  it("is owner only, off by default, and saves on/off", async () => {
    expect(await (await GET()).json()).toEqual({ on: false, since: null });
    expect((await PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify({ on: true }) }))).status).toBe(200);
    expect(h.settings["hub.agents"]).toEqual({ on: true, since: expect.any(String) });
    expect((await PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify({ on: "yes" }) }))).status).toBe(400);
    expect((await PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify({ on: false, extra: 1 }) }))).status).toBe(400);
  });
  it("the route is guarded for the owner on both ways (source guard)", () => {
    const src = readFileSync("src/app/api/hub-agents/route.ts", "utf8");
    expect(src.match(/requireCapability\("owner_only"\)/g)).toHaveLength(2);
  });
});

function seed(on: boolean) {
  for (const k of Object.keys(h.settings)) delete h.settings[k];
  h.settings["hub.agents"] = { on };
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  const now = new Date();
  const base = { note: null, executor: null, dueAt: null, priority: "normal", board: "main", linkType: null, linkId: null, source: "ui", archivedAt: null, countries: [], startedAt: null, startedBy: null, doneAt: null, proof: null, createdAt: now, updatedAt: now };
  rows(h.db.task).push(
    { ...base, id: "t-hermes", title: "هوكات", status: "new", assignee: "hermes" },
    { ...base, id: "t-muse", title: "فيديوهات", status: "new", assignee: "muse" },
    { ...base, id: "t-claude", title: "تقرير", status: "new", assignee: "claude" },
  );
  const ap = { ref: null, why: "w", analysis: null, numbers: [], options: [{ key: "approve", label: "موافق" }], amount: null, urgency: "orange", status: "pending", source: "mcp", kind: null, expiresAt: null, postponedUntil: null, chosenOption: null, decisionNote: null, decidedBy: null, decidedAt: null, wakeOwner: false, notifiedAt: null, runRef: null, nodeId: null, actedAt: null, createdAt: now, updatedAt: now };
  rows(h.db.approval).push(
    { ...ap, id: "a-hermes", title: "قرار هيرمز", workflowKey: null, requestedBy: "hermes" },
    { ...ap, id: "a-muse-task", title: "قرار على مهمة ميوز", workflowKey: "wf-muse", requestedBy: null },
  );
  rows(h.db.workflow).push({ id: "w1", key: "wf-muse", name: "x", assigneeKey: "muse", archivedAt: null });
}
