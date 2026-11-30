/**
 * LEGO · L15 — the rules at run time: the time window holds a piece and lets it go when it opens, a broken rule does what its «وإذا انكسرت» says (and the run shows it), a message is checked before it goes, and «ممنوع يتكرر» drops what repeats inside the period.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { alone, breachOf, checkMessage, checkRepeats, checkTime } from "@/core/run-rules";
import { siteConfigFrom } from "@/core/step-exec";
import type { RuleLike } from "@/core/sentence-rules";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, notices: [] as { title: string }[], audits: [] as string[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, a: string) => void h.audits.push(a) }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ createNotification: async (i: { title: string }) => (h.notices.push(i), { created: true, id: "n" }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "owner.wake_kinds" ? [] : { mode: "awake", schedule: { enabled: false, awake: "10:00", asleep: "23:00" }, switch: "manual" }) }));

import { executeWorkflow, type ExecDeps } from "@/server/step-exec";
import { enforceRepeats, guardOutgoing, releaseHeldRuns } from "@/server/run-rules";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const seg = (o: Record<string, string>) => Object.entries(o).map(([slot, value]) => ({ slot, value }));
const rule = (kind: string, words: Record<string, string>, then: string | null = null, scope = "all"): RuleLike => ({ id: kind + then, key: null, kind, segs: seg(words), then, scope, enabled: true });
// 03:00 UTC = 06:00 Amman (closed for a 10:00-22:00 window); 10:00 UTC = 13:00 Amman (open)
const CLOSED = new Date("2026-11-30T03:00:00Z");
const OPEN = new Date("2026-11-30T10:00:00Z");
const TIME = (then: string | null = null) => rule("time", { what: "أي قطعة بدها موافقتي", window: "10:00-22:00" }, then);

describe("the pure checks", () => {
  it("the window: a piece that is under it waits until it opens; a piece that is not under any is free", () => {
    expect(checkTime([TIME()], "approve", CLOSED, "job")).toMatchObject({ ok: false, breach: "hold", opensAt: "10:00" });
    expect(checkTime([TIME()], "approve", OPEN, "job").ok).toBe(true);
    expect(checkTime([TIME()], "calc", CLOSED, "job").ok).toBe(true);
    expect(checkTime([TIME("ارفضه وكمّل")], "approve", CLOSED, "job").breach).toBe("skip");
  });
  it("what «وإذا انكسرت» means for the run", () => {
    expect(breachOf("وقّف وارجع لـClaude", "hold")).toBe("stop");
    expect(breachOf("اسألني", "hold")).toBe("ask");
    expect(breachOf("نبّهني بس", "hold")).toBe("notify");
    expect(breachOf("بدّل الصياغة", "hold")).toBe("rephrase");
    expect(breachOf(null, "hold")).toBe("hold");
  });
  it("a message: no customer data, what the rule says it must hold, the mention alone on the last line", () => {
    const must = rule("must", { target: "كل رسالة", how: "يخلص مع", value: "شكراً" });
    expect(checkMessage("مرحبا\nشكراً", [must], "msg", "job").ok).toBe(true);
    expect(checkMessage("مرحبا", [must], "msg", "job")).toMatchObject({ ok: false, breach: "rephrase" });
    expect(checkMessage("اتصل 0791234567", [], "msg", "job")).toMatchObject({ ok: false, breach: "stop" });
    expect(checkMessage("خبر\n@sami", [], "post", "job", "@sami").ok).toBe(true);
    expect(checkMessage("@sami خبر", [], "post", "job", "@sami")).toMatchObject({ ok: false });
    expect(checkMessage("خبر @sami\nتفاصيل", [], "post", "job", ["@sami"]).ok).toBe(false);
    expect(alone("a\n@x", "@x")).toBe(true);
    expect(alone("@x\na", "@x")).toBe(false);
  });
  it("repeats inside the period are found by the item's own key; outside the period they are not", () => {
    const once = rule("once", { what: "نفس الفيديو", period: "يوم" }, "ارفضه وكمّل");
    const hist = new Map([["v1", [new Date(OPEN.getTime() - 3_600_000)]], ["v2", [new Date(OPEN.getTime() - 3 * 86_400_000)]]]);
    const r = checkRepeats([{ id: "v1" }, { id: "v2" }, { id: "v3" }], hist, [once], OPEN, "job")!;
    expect(r.items).toEqual([{ id: "v1" }]);
    expect(r.keep).toEqual([{ id: "v2" }, { id: "v3" }]);
    expect(checkRepeats([{ id: "v3" }], hist, [once], OPEN, "job")).toBeNull();
  });
});

describe("the run", () => {
  const make = (nodes: object[], assigneeKey = "claude") =>
    h.db.workflow.create({ data: { ...jobRow("job", nodes.map((n: any) => n.id)), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, ...nodes], edges: nodes.map((n: any, i) => ({ from: i === 0 ? "start" : (nodes[i - 1] as any).id, to: n.id })) }, executor: "claude_mcp", assigneeKey, wake: "site_run", number: 1 } });
  const site = (id: string, piece: string, slots: Record<string, string>, type = "step") => ({ id, type, label: piece, permission: "green", piece, slots, executor: "system", assignee: "site" });
  const gate = { id: "g", type: "approval", label: "استنّى موافقتي على الإطلاق", permission: "red", piece: "approve", slots: { text: "الإطلاق" }, otherwise: "وقّف", executor: "person", assignee: "owner" };
  const deps = (at: Date): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => [], sleep: async () => undefined, now: () => at, telegram: null });
  const addRule = (r: RuleLike) => h.db.sentenceRule.create({ data: { kind: r.kind, segs: r.segs, then: r.then, scope: r.scope, enabled: true, order: 0, source: "ui" } });

  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.notices.length = 0;
    h.audits.length = 0;
  });

  it("an approval outside the window is held; the worker lets it go when the window opens and the decision opens then", async () => {
    await addRule(TIME());
    await make([site("a", "notify", { how: "بصمت" }, "notify"), gate, site("c", "notify", { how: "برنّة" }, "notify")]);
    const r = await executeWorkflow("job", owner, deps(CLOSED));
    expect(r).toMatchObject({ status: "waiting", handedOver: { id: "g" } });
    expect(rows(h.db.approval)).toHaveLength(0);
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).g).toMatchObject({ status: "waiting" });
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).g.note).toContain("بتكمّل الساعة 10:00");
    expect(rows(h.db.workflowRun)[0]!.bag.hold).toMatchObject({ node: "g" });
    expect(await releaseHeldRuns(CLOSED)).toBe(0);
    expect(await releaseHeldRuns(OPEN)).toBe(1);
    expect(rows(h.db.approval)).toHaveLength(1);
    expect(rows(h.db.workflowRun)[0]!.bag.hold).toBeUndefined();
  });

  it("a broken window with «ارفضه وكمّل» leaves the piece out and the run goes on", async () => {
    await addRule(TIME("ارفضه وكمّل"));
    await make([gate, site("c", "notify", { how: "برنّة" }, "notify")]);
    const r = await executeWorkflow("job", owner, deps(CLOSED));
    expect(r.status).toBe("ok");
    const st = rows(h.db.workflowRun)[0]!.nodeStates as any;
    expect(st.g.status).toBe("skipped");
    expect(st.g.note).toContain("اتخطّت وكمّلنا");
    expect(st.c.status).toBe("done");
    expect(h.audits).toContain("run.rule_breach");
  });

  it("«نبّهني بس» tells the owner and goes on; «اسألني» gives the piece to the owner and waits", async () => {
    await addRule(TIME("نبّهني بس"));
    await make([gate]);
    await executeWorkflow("job", owner, deps(CLOSED));
    expect(h.notices.some((n) => n.title.includes("قاعدة انكسرت"))).toBe(true);
    expect(rows(h.db.approval)).toHaveLength(1);
  });

  it("«اسألني» gives the piece to the owner", async () => {
    await addRule(TIME("اسألني"));
    await make([gate]);
    const r = await executeWorkflow("job", owner, deps(CLOSED));
    expect(r.status).toBe("waiting");
    expect(rows(h.db.handoff)[0]).toMatchObject({ assignee: "owner", nodeId: "g", kind: "needs_input" });
  });

  it("a repeat drops the items that were done before inside the period, and the piece says so", async () => {
    await addRule(rule("once", { what: "نفس الفيديو", period: "يوم" }));
    const wf = await make([site("a", "top", { n: "9", by: "التقييم" })]);
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "old", status: "ok", startedAt: new Date(OPEN.getTime() - 3_600_000), nodeStates: {}, bag: { items: [{ id: "v1", score: 5 }] } } });
    await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: "site-now", status: "running", startedAt: OPEN, nodeStates: {}, bag: { items: [{ id: "v1", score: 9 }, { id: "v2", score: 8 }] } } });
    const e = await enforceRepeats({ id: wf.id, key: "job", name: "job" }, { id: "a", label: "x" }, "site-now", [{ id: "v1", score: 9 }, { id: "v2", score: 8 }], await (await import("@/server/run-rules")).loadRuleLikes(), OPEN);
    expect(e.items).toEqual([{ id: "v2", score: 8 }]);
    expect(e.note).toContain("اتشالت وكمّلنا");
  });

  it("an outgoing message is checked with the rules that are on", async () => {
    await addRule(rule("must", { target: "كل رسالة", how: "يخلص مع", value: "شكراً" }));
    await h.db.actor.create({ data: { key: "sami", name: "سامي", kind: "person", active: true } });
    expect((await guardOutgoing("مرحبا", { piece: "msg", slots: {} }, "job")).ok).toBe(false);
    expect((await guardOutgoing("مرحبا\nشكراً", { piece: "msg", slots: {} }, "job")).ok).toBe(true);
    expect((await guardOutgoing("خبر\n@sami", { piece: "post", slots: { mention: "sami" } }, "job")).ok).toBe(true);
    expect((await guardOutgoing("@sami خبر", { piece: "post", slots: { mention: "sami" } }, "job")).ok).toBe(false);
  });
});
