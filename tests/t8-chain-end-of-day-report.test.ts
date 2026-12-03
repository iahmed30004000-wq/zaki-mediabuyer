/**
 * T8 · #49 end-of-day-report as a chain of pieces: the pure shape (ids kept, valid drawing), the plan (who does each step, where it stops and with which sentence), and «جرّب» on mocked clients — the step report, zero outbound
 * writes (a GET-only trap on the orders door, nothing written to the database), and the approval gate.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS, chainOf } from "@/core/job-chains/index";
import { chainGraph, chainState } from "@/core/job-chains";
import { GraphSchema } from "@/core/workflow";
import { chainJob, expectNothingWritten, NOW, omsFetch, order, planOf, withPlaceholders } from "./helpers/chain-try";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({ loadPageSpend: async () => null }));
const site = vi.hoisted(() => ({ replies: null as null | { unanswered: number | null; firstResponseMin: number | null; measuredAt: string | null } }));
vi.mock("@/server/site-reads", () => ({
  readRunTableToday: async () => ({ counts: { done: 12, broke: 1, missed: 2 }, problems: [{ task: "#12 مهمة تجريبية", state: "تعطّلت", why: "خطوة وقفت" }, { task: "#7 مهمة تانية", state: "فاتت", why: "" }] }),
  readRepliesLast: async () => site.replies,
  DAY_NUMBERS: [["spend", "الصرف"], ["ordersIn", "الطلبات"], ["confirmed", "المؤكد"], ["delivered", "المُسلَّم"]],
  todayKey: () => "2026-12-03",
}));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: { spend: 120.5, ordersIn: 9, confirmed: null, delivered: 4 }, avg7: {}, prev: {} }, products: [] }) }));

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
process.env.REPLIES_BASE_URL = "https://replies.test";
const real = chainOf("end-of-day-report")!;
const IDS = ["s1", "s2", "s3", "s4", "s5"];
const { chain, graph: before } = withPlaceholders(real, IDS);
let seen: { url: string; method: string }[];

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  seen = [];
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
});

const tryIt = async (orders: unknown[] = []) =>
  tryJob("end-of-day-report", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps every old step id and the job's trigger, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "end-of-day-report")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    const ids = g.nodes.map((n) => n.id);
    for (const old of IDS) expect(ids).toContain(old);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "read", "read", "ask", "write", "approve", "post"]);
    expect(chainState(chain, g)).toBe("already");
  });
  it("what nobody defined is written down, and no figure is in the public chain", () => {
    expect(real.undefined ?? []).toHaveLength(2);
    expect(JSON.stringify(real.steps)).not.toMatch(/\d{2,}/);
  });
});

describe("the plan: who does each step and where it stops", () => {
  it("matches the design", async () => {
    const plan = await planOf(chain, before);
    expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual([["s1", "site", null],["s2", "site", null],["s3", "site", null],["s5", "handoff", "muse"],["s4", "handoff", "claude"],["s5b", "handoff", null],["s5c", "handoff", "owner"]]);
    expect((plan.find((p) => p.node.id === "s5c") as any).reason).toBe("ناقص: وين بينكتب التقرير بالورك سبيس (أي لوح أو موضوع) — اكتبه بالخطوة");
  });
});

describe("«جرّب»: nothing is written, sent or called", () => {
  it("the step report, no write, GET-only", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt([]);
    expect(r.steps.map((x) => [x.id, x.kind])).toEqual([["s1", "read"],["s2", "read"],["s3", "missing"],["s5", "queue"],["s4", "after"],["s5b", "after"],["s5c", "after"]]);
    expect(r.steps.find((x) => x.id === "s3")!.note).toContain("ناقص مفتاح: مفتاح نظام الردود — حطّه من الربط ← نظام الردود");
    for (const x of seen) expect(x).toMatchObject({ method: "GET" });
    expectNothingWritten(rows);
  });
  it("approval gate: the yellow step is never the site's before the owner's yes — the try stops at the approval, sends nothing", async () => {
    const plan = await planOf(chain, before);
    const at = plan.findIndex((p) => p.node.piece === "approve");
    expect(at).toBeGreaterThan(-1);
    expect(plan.slice(0, at).every((p) => p.node.permission !== "yellow")).toBe(true);
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    const stop = r.steps.findIndex((x) => x.kind === "approval" || x.kind === "after");
    expect(stop).toBeGreaterThan(-1);
    expect(r.steps.slice(stop).every((x) => x.kind === "approval" || x.kind === "after" || x.kind === "missing")).toBe(true);
    expect(r.steps.some((x) => x.kind === "would")).toBe(false);
    expectNothingWritten(rows);
  });


  it("with the replies key: the day's three reads say their lines — a number the site does not know is «—», never zero", async () => {
    process.env.REPLIES_TOKEN = "t-not-real";
    site.replies = { unanswered: 3, firstResponseMin: 4.5, measuredAt: "2026-12-03T11:30:00Z" };
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    delete process.env.REPLIES_TOKEN;
    expect(r.steps.slice(0, 3).map((x) => [x.id, x.kind])).toEqual([["s1", "read"], ["s2", "read"], ["s3", "read"]]);
    expect(r.steps[0]!.note).toBe("جدول اليوم: تمت 12 · تعطّلت 1 · فاتت 2");
    expect(r.steps[1]!.note).toBe("أرقام اليوم: الصرف 120.5 · الطلبات 9 · المؤكد — · المُسلَّم 4");
    expect(r.steps[2]!.note).toBe("قدرة الرد: 3 منتظر، أول رد 4.5 دقيقة");
    expect(r.steps[3]).toMatchObject({ id: "s5", kind: "queue" });
    expect(seen).toEqual([]);
    expectNothingWritten(rows);
  });
});
