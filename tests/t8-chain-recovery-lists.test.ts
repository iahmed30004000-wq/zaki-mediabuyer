/**
 * T8 · #39 recovery-lists as a chain of pieces. «جرّب»: the SITE counts the orders in the «new» queue from the orders door (a number, through a mocked OMS), stops at the floor nobody defined with its own sentence, lists the
 * model's and the writing steps as Claude's (queued, never done), shows the notice instead of sending it, writes nothing and calls nothing outside. A missing orders key stops with the exact sentence.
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

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const real = chainOf("recovery-lists")!;
const IDS = ["s1", "s2", "s3", "s4", "s5", "s6"];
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
  tryJob("recovery-lists", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });
const QUEUE = [order("o1", "TRF01", "new", null), order("o2", "TRF01", "new", null), order("o3", "TRF01", "confirmed", null), { ...order("o4", "TRF01", "new", null), is_fake: true }];

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps every old step id, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "recovery-lists")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    const ids = g.nodes.map((n) => n.id);
    for (const old of IDS) expect(ids).toContain(old);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "filter", "read", "filter", "act", "act", "notify"]);
    expect(chainState(chain, g)).toBe("already");
    expect(JSON.stringify(real.steps)).not.toMatch(/\d{2,}/);
  });
  it("what nobody defined is written down", () => expect(real.undefined).toHaveLength(3));
});

describe("the plan", () => {
  it("the count and the notice are the site's; the floor and the criterion stop with their sentences; filling and returning orders go to Claude", async () => {
    const plan = await planOf(chain, before);
    expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual([["s1", "site", null], ["s2", "handoff", "owner"], ["s2b", "handoff", "claude"], ["s6", "handoff", "owner"], ["s3", "handoff", "claude"], ["s4", "handoff", "claude"], ["s5", "site", null]]);
    expect((plan[1] as any).reason).toContain("ناقص: الحد الأدنى لطابور الجديد");
    expect((plan[3] as any).reason).toBe("ناقص: معيار طلبات الاسترجاع (الشرط على حقل من القائمة) — اكتبه بالخطوة");
  });
});

describe("«جرّب»", () => {
  it("without the orders key: the exact sentence, no call, nothing written", async () => {
    delete process.env.OMS_TOKEN;
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "missing", note: "ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS" });
    expect(r.ok).toBe(false);
    expect(seen).toEqual([]);
    expectNothingWritten(rows);
  });

  it("with the key: counts the real «new» queue (fakes and other states left out), stops at the floor, only GETs, nothing written", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt(QUEUE);
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["s1", "read"], ["s2", "missing"], ["s2b", "queue"], ["s6", "after"], ["s3", "after"], ["s4", "after"], ["s5", "after"]]);
    expect(r.steps[0]!.note).toContain("2 طلب بطابور الجديد");
    expect(r.steps[1]!.note).toContain("ناقص: الحد الأدنى لطابور الجديد");
    expect(r.ok).toBe(false);
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) expect(s).toMatchObject({ method: "GET" });
    expectNothingWritten(rows);
    expect(JSON.stringify(r)).not.toMatch(/o1|o2|TRF01/); // a count, never an order
  });

  it("once the owner types the floor, the try goes on to Claude's read and queues the writes — still nothing done", async () => {
    await chainJob(h.db, chain, before);
    const wf = rows("workflow")[0]!;
    wf.graph = { ...wf.graph, nodes: wf.graph.nodes.map((n: any) => (n.id === "s2" ? { ...n, slots: { cond: "orders < 999" } } : n)) };
    const r = await tryIt(QUEUE);
    expect(r.steps.map((s) => [s.id, s.kind]).slice(0, 3)).toEqual([["s1", "read"], ["s2", "read"], ["s2b", "queue"]]);
    expect(r.steps[1]!.note).toContain("1");
    expect(r.steps.slice(3).every((s) => s.kind === "after")).toBe(true);
    for (const s of seen) expect(s.method).toBe("GET");
    expectNothingWritten(rows);
  });

  it("a queue it does not know is said, not guessed", async () => {
    await chainJob(h.db, chain, before);
    const wf = rows("workflow")[0]!;
    wf.graph = { ...wf.graph, nodes: wf.graph.nodes.map((n: any) => (n.id === "s1" ? { ...n, slots: { ...n.slots, what: "عدد الطلبات بطابور المؤجل" } } : n)) };
    const r = await tryIt(QUEUE);
    expect(r.steps[0]!.kind).toBe("failed");
    expect(r.steps[0]!.note).toContain("الطابور الوحيد اللي بعرفه هو «الجديد»");
  });
});
