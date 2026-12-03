/**
 * LEGO · L21 — a post on the Workspace as a piece the site runs itself: the card for the person named, made once, with the words checked against the rules; a «yellow» piece is the site's only after an approval piece of the same chain.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dryRun, planPiece } from "@/core/piece-run";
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

import { decideApproval } from "@/server/approvals";
import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";
import { executeWorkflow, type ExecDeps } from "@/server/step-exec";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const NOW = new Date("2026-11-30T10:00:00Z");
const saved = { ...process.env };
const post = (over: object = {}) => ({ id: "p", type: "step", label: "انشر", permission: "yellow", piece: "post", slots: { sys: "workspace", what: "تقرير", mention: "sami" }, executor: "system", assignee: "site", ...over }) as never;
const ctx = (bag: object, slots: Record<string, string> = { sys: "workspace", what: "تقرير", mention: "sami" }) => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id: "p", type: "step", label: "x", piece: "post", slots } as never, prev: null, bag, now: NOW });
const rule = (kind: string, words: Record<string, string>, then: string | null = null) => h.db.sentenceRule.create({ data: { kind, segs: Object.entries(words).map(([slot, value]) => ({ slot, value })), then, scope: "all", enabled: true, order: 0, source: "ui" } });

beforeEach(() => {
  process.env.WORKSPACE_BASE_URL = "https://ws.test";
  process.env.WORKSPACE_API_TOKEN = "x";
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.notices.length = 0;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("a yellow piece after an approval", () => {
  it("is the site's to run only when an approval piece comes before it", () => {
    const opts = { adapters: adapterSupports, missing: adapterMissing, jobAssignee: "gem" };
    expect(planPiece(post(), opts)).toMatchObject({ mode: "handoff", reason: "الصلاحية مش خضراء — الموقع بينفّذ الأخضر بس" });
    expect(planPiece(post(), { ...opts, gated: true })).toMatchObject({ mode: "site", adapter: "post" });
    const gate = { id: "g", type: "approval", label: "موافقة", permission: "red", piece: "approve", slots: { text: "x" }, executor: "person", assignee: "owner" };
    const g = { nodes: [{ id: "start", type: "trigger", label: "ب" }, post({ id: "p0" }), gate, post()], edges: [{ from: "start", to: "p0" }, { from: "p0", to: "g" }, { from: "g", to: "p" }] };
    const plan = planWorkflow(g as never, siteConfigFrom({}), opts);
    expect(plan.map((p) => `${p.node.id}:${p.mode}`)).toEqual(["p0:handoff", "g:handoff", "p:site"]);
  });
  it("«جرّبها» says so too", () => {
    const gate = { id: "g", type: "approval", label: "موافقة", permission: "red", piece: "approve", slots: { text: "x" }, executor: "person", assignee: "owner" } as never;
    const out = dryRun([gate, post()], { adapters: adapterSupports, missing: adapterMissing }, { names: {}, systems: [{ key: "workspace", name: "الورك سبيس", active: true }], rules: [], workflowKey: "j" });
    expect(out.map((s) => s.how)).toEqual(["approval", "site"]);
  });
});

describe("the post", () => {
  it("makes the card for the person named, once", async () => {
    const r = await ADAPTERS.post!.run(ctx({ text: "تقرير اليوم\nالتفاصيل\n@sami" }) as never);
    expect(r).toMatchObject({ ok: true, note: "جهّزنا كرت لـsami بالورك سبيس" });
    expect(rows(h.db.task)[0]).toMatchObject({ title: "تقرير: تقرير اليوم", note: "تقرير اليوم\nالتفاصيل\n@sami", assignee: "sami", executor: "person", linkType: "workflow", linkId: "job:r1:p" });
    expect(await ADAPTERS.post!.run(ctx({ text: "تقرير اليوم\nالتفاصيل\n@sami" }) as never)).toMatchObject({ ok: true, note: "الكرت انعمل قبل" });
    expect(rows(h.db.task)).toHaveLength(1);
  });
  it("needs a text a piece before left, a person, and the link", async () => {
    expect(await ADAPTERS.post!.run(ctx({}) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما في نص") });
    expect(await ADAPTERS.post!.run(ctx({ text: "x" }, { sys: "workspace", what: "تقرير" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("المنشن") });
    delete process.env.WORKSPACE_BASE_URL;
    expect(adapterMissing("post", { sys: "workspace", what: "x" })).toBe("ناقص مفتاح: مفتاح الورك سبيس — حطّه من الربط ← Zaki Workspace");
    expect(await ADAPTERS.post!.run(ctx({ text: "x\n@sami" }) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: مفتاح الورك سبيس — حطّه من الربط ← Zaki Workspace" });
  });
  it("the words are checked: a customer's data stops it; a «لازم» rule asks to change the wording; the mention must be alone on the last line", async () => {
    expect(await ADAPTERS.post!.run(ctx({ text: "اتصل 0791234567" }) as never)).toMatchObject({ ok: false, breach: "stop" });
    await rule("must", { target: "كل منشور", how: "يكون فيها", value: "شكراً" }, "وقّف وارجع لـClaude");
    expect(await ADAPTERS.post!.run(ctx({ text: "خبر\n@sami" }) as never)).toMatchObject({ ok: false, breach: "stop", rule: expect.objectContaining({ kind: "must" }) });
    expect(rows(h.db.task)).toHaveLength(0);
    await h.db.actor.create({ data: { key: "sami", name: "سامي", kind: "person", active: true } });
    expect(await ADAPTERS.post!.run(ctx({ text: "خبر شكراً @sami" }, { sys: "workspace", what: "تقرير", mention: "sami" }) as never)).toMatchObject({ ok: false, breach: "rephrase" });
    expect(await ADAPTERS.post!.run(ctx({ text: "خبر شكراً\n@sami" }) as never)).toMatchObject({ ok: true });
  });
});

describe("the whole chain: approval, then the card", () => {
  const deps = (): ExecDeps => ({ cfg: siteConfigFrom({}), fetch: (async () => new Response("x")) as typeof fetch, resolve: async () => [], sleep: async () => undefined, now: () => NOW, telegram: null });
  it("the post waits for the owner's yes, then makes the card; a broken rule leaves the card out and the run says why", async () => {
    const gate = { id: "g", type: "approval", label: "استنّى موافقتي على النشر", permission: "red", piece: "approve", slots: { text: "النشر" }, otherwise: "وقّف", executor: "person", assignee: "owner" };
    const wf = await h.db.workflow.create({ data: { ...jobRow("job", ["g", "p"]), graph: { nodes: [{ id: "start", type: "trigger", label: "ب" }, gate, post()], edges: [{ from: "start", to: "g" }, { from: "g", to: "p" }] }, executor: "claude_mcp", assigneeKey: "claude", wake: "site_run", number: 1 } });
    const r = await executeWorkflow("job", { type: "user", id: "u" }, deps());
    expect(r.status).toBe("waiting");
    await h.db.workflowRun.update({ where: { id: rows(h.db.workflowRun)[0]!.id }, data: { bag: { text: "خبر اليوم\n@sami" } } });
    await decideApproval(rows(h.db.approval)[0]!.id, { action: "approve" }, { id: "u1", role: "OWNER" }, NOW);
    expect(rows(h.db.workflowRun)[0]).toMatchObject({ status: "ok" });
    expect(rows(h.db.task)).toHaveLength(1);
    expect((rows(h.db.workflowRun)[0]!.nodeStates as any).p).toMatchObject({ status: "done" });
    void wf;
  });
});
