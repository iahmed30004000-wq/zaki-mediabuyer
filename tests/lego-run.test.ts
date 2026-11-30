/**
 * LEGO · L9 — running a chain of pieces: who carries each piece out, the words of a handoff (the instruction, the result before it, the rules), the dry run, and the walk by the site — it runs the pieces it can, hands
 * the next to its agent, and goes on when that one is done.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dryRun, handoffPrompt, planPiece, rulesTouching, shortResult } from "@/core/piece-run";
import { planWorkflow, siteConfigFrom } from "@/core/step-exec";
import type { WfNode } from "@/core/workflow";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as string[], notices: [] as { key?: string; title: string; body?: string; urgency: string }[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void h.audits.push(action) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({
  createNotification: async (i: { key?: string; title: string; body?: string; urgency: string }) => {
    if (i.key && h.notices.some((n) => n.key === i.key)) return { created: false, id: "n" };
    h.notices.push(i);
    return { created: true, id: "n" };
  },
}));

import { continueRun, executeWorkflow, type ExecDeps } from "@/server/step-exec";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const NOW = new Date("2026-11-30T10:00:00.000Z");
const deps = (): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => ["93.184.216.34"], sleep: async () => undefined, now: () => NOW, telegram: null });

const node = (over: Partial<WfNode>): WfNode => ({ id: "s1", type: "step", label: "x", permission: "green", ...over }) as WfNode;
const DOERS = {
  actors: [
    { key: "claude", kind: "agent" as const, active: true, thinks: true, deskOrder: 1 },
    { key: "gem", kind: "agent" as const, active: true, thinks: true, deskOrder: 2 },
  ],
  reach: [{ actorKey: "claude", system: "sheets", state: "cut" }],
};

describe("who carries a piece out", () => {
  it("the site runs a site piece that has an adapter, and hands one that has none to the job's agent", () => {
    const n = node({ piece: "notify", slots: { how: "برنّة" }, executor: "system", assignee: "site" });
    expect(planPiece(n, { adapters: new Set(["notify"]), doers: DOERS })).toMatchObject({ mode: "site", adapter: "notify" });
    expect(planPiece(n, { adapters: new Set(), doers: DOERS, jobAssignee: "gem" })).toMatchObject({ mode: "handoff", assignee: "gem" });
  });
  it("a piece the owner gave to a person goes to him; an agent's goes to the agent", () => {
    expect(planPiece(node({ piece: "ask", slots: {}, executor: "person", assignee: "someone" }), { doers: DOERS })).toMatchObject({ mode: "handoff", assignee: "someone" });
    expect(planPiece(node({ piece: "write", slots: { kind: "رسالة" }, executor: "agent", assignee: "gem" }), { doers: DOERS })).toMatchObject({ mode: "handoff", assignee: "gem" });
  });
  it("an agent cut from the system is not given the piece: it goes to the fallback with the reason", () => {
    const p = planPiece(node({ piece: "read", slots: { sys: "sheets", obj: "x" }, executor: "agent", assignee: "claude" }), { doers: DOERS }, (k) => (k === "claude" ? "Claude" : "الشيت"));
    expect(p).toMatchObject({ mode: "handoff", assignee: "owner", cut: "sheets" });
    expect(p?.reason).toContain("مقطوع");
  });
  it("a piece nobody was chosen for goes to the first agent on the desks who can reach it", () => {
    expect(planPiece(node({ piece: "read", slots: { sys: "sheets" }, executor: "claude_mcp" }), { doers: DOERS })).toMatchObject({ assignee: "gem" });
  });
  it("an old step (no piece) is not a piece: the old plan decides", () => {
    expect(planPiece(node({}), { doers: DOERS })).toBeNull();
  });
  it("the plan of a chain: site pieces first; a node with an old site executor keeps its old way", () => {
    const g = { nodes: [{ id: "start", type: "trigger", label: "ب", permission: "green" }, node({ id: "a", piece: "notify", slots: { how: "برنّة" }, executor: "system", assignee: "site" }), node({ id: "b", piece: "write", slots: { kind: "رسالة" }, executor: "agent", assignee: "gem" })], edges: [{ from: "start", to: "a" }, { from: "a", to: "b" }] };
    const plan = planWorkflow(g as never, siteConfigFrom({}), { adapters: new Set(["notify"]), doers: DOERS });
    expect(plan.map((p) => p.mode)).toEqual(["site", "handoff"]);
    expect(plan[1]).toMatchObject({ assignee: "gem" });
  });
});

describe("words", () => {
  it("a result is one short line and never a customer's data", () => {
    expect(shortResult("  كذا \n  سطر  ")).toBe("كذا سطر");
    expect(shortResult("x".repeat(500))!.length).toBe(200);
    expect(shortResult("اتصل على 0791234567")).toMatch(/انحجبت/);
    expect(shortResult("")).toBeNull();
  });
  it("a handoff says what to do, what the piece before found, and the rules that touch it", () => {
    const text = handoffPrompt({ piece: "write", slots: { kind: "رسالة" }, otherwise: undefined, prompt: undefined }, "لقينا 12 طلب", undefined, ["ممنوع X"])!;
    expect(text).toContain("المطلوب");
    expect(text).toContain("نتيجة القطعة اللي قبلها: لقينا 12 طلب");
    expect(text).toContain("القواعد اللي بتنطبق: ممنوع X");
  });
  it("the rules that touch a piece: words rules for pieces that send words; off rules and other tasks' rules do not", () => {
    const R = (kind: string, enabled = true, scope = "all") => ({ id: kind, key: null, kind, segs: kind === "ban" ? [{ slot: "kind", value: "الرسائل" }, { slot: "field", value: "فيه" }, { slot: "value", value: "ك" }] : [], then: null, scope, enabled });
    expect(rulesTouching("msg", [R("ban")], "job")).toHaveLength(1);
    expect(rulesTouching("calc", [R("ban")], "job")).toHaveLength(0);
    expect(rulesTouching("msg", [R("ban", false)], "job")).toHaveLength(0);
    expect(rulesTouching("msg", [R("ban", true, "other")], "job")).toHaveLength(0);
  });
});

describe("the dry run", () => {
  it("says for every piece who, from where, the link, the rules and what is missing", () => {
    const nodes = [
      node({ id: "start", type: "trigger", label: "كل يوم" }),
      node({ id: "a", piece: "read", slots: { sys: "sheets" }, executor: "agent", assignee: "claude" }),
      node({ id: "b", piece: "notify", slots: { how: "برنّة" }, executor: "system", assignee: "site" }),
      node({ id: "c", piece: "deep", slots: {}, executor: "agent", assignee: "gem" }),
    ];
    const out = dryRun(nodes, { adapters: new Set(["notify"]), doers: DOERS }, { names: { claude: "Claude", gem: "Gem" }, systems: [{ key: "sheets", name: "الشيت", active: false }], rules: [], workflowKey: "job" });
    expect(out.map((s) => s.how)).toEqual(["trigger", "handoff", "site", "handoff"]);
    expect(out[1]).toMatchObject({ who: "Claude", from: "الشيت", link: "cut" });
    expect(out[1]!.missing.join(" ")).toContain("موقوف");
    expect(out[2]).toMatchObject({ who: "الموقع", missing: [] });
    expect(out[3]!.missing.join(" ")).toContain("ناقصة كلمة");
  });
});

describe("the walk by the site", () => {
  const make = async (nodes: object[], assigneeKey = "gem") => {
    const g = { nodes: [{ id: "start", type: "trigger", label: "بداية" }, ...nodes], edges: nodes.map((n: any, i) => ({ from: i === 0 ? "start" : (nodes[i - 1] as any).id, to: n.id })) };
    return h.db.workflow.create({ data: { ...jobRow("job", nodes.map((n: any) => n.id)), graph: g, executor: "claude_mcp", assigneeKey, number: 1 } });
  };
  beforeEach(async () => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.audits.length = 0;
    h.notices.length = 0;
    await h.db.actor.create({ data: { key: "gem", name: "جيم", kind: "agent", active: true, thinks: true } });
  });

  it("runs its own piece, then hands the next to the agent with the instruction and the result before it", async () => {
    await make([
      { id: "a", type: "notify", label: "نبّهني", permission: "green", piece: "notify", slots: { how: "برنّة" }, executor: "system", assignee: "site" },
      { id: "b", type: "step", label: "اكتب رسالة", permission: "green", piece: "write", slots: { kind: "رسالة" }, executor: "agent", assignee: "gem" },
    ]);
    const r = await executeWorkflow("job", owner, deps());
    expect(r.status).toBe("waiting");
    expect(r.ran).toMatchObject([{ id: "a", status: "done" }]);
    expect(h.notices).toHaveLength(1);
    const ho = rows(h.db.handoff)[0]!;
    expect(ho).toMatchObject({ assignee: "gem", nodeId: "b" });
    const prompt = (ho.context as { prompt: string }).prompt;
    expect(prompt).toContain("المطلوب");
    expect(prompt).toContain("نتيجة القطعة اللي قبلها: انبعت إشعار للمالك");
  });

  it("goes on after the agent's piece is done: the rest runs, and the run ends ok (never twice)", async () => {
    await make([
      { id: "a", type: "step", label: "اكتب رسالة", permission: "green", piece: "write", slots: { kind: "رسالة" }, executor: "agent", assignee: "gem" },
      { id: "b", type: "notify", label: "نبّهني", permission: "green", piece: "notify", slots: { how: "برنّة" }, executor: "system", assignee: "site" },
    ]);
    // the site runs nothing first: the run is the site's only once it has started (a run started by someone else is not continued)
    expect(await continueRun("job", "agent-run", owner, deps())).toBeNull();
    const wf = rows(h.db.workflow)[0]!;
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "site-r1", status: "running", startedAt: NOW, trigger: "manual", nodeStates: { start: { status: "done", at: NOW.toISOString() }, a: { status: "done", at: NOW.toISOString(), note: "كتبنا 3 رسائل" } } } });
    const r = await continueRun("job", "site-r1", owner, deps());
    expect(r?.status).toBe("ok");
    expect(r?.ran.map((x) => x.id)).toEqual(["b"]);
    expect(h.notices[0]!.body).toBe("كتبنا 3 رسائل");
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "ok" });
    // the same notice is not sent twice if the run is continued again
    await continueRun("job", "site-r1", owner, deps());
    expect(h.notices).toHaveLength(1);
  });
});
