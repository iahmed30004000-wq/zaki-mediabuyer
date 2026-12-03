/**
 * T8 · D161 — #41 zaki-pages-followup as a chain of pieces: «جرّب» does the real read of the orders (through a mocked OMS door), compares with the owner's target cost, stops at the one thing nobody defined (the weak-page
 * threshold) with its own sentence, shows the notice instead of sending it, and writes nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS, chainOf } from "@/core/job-chains/index";
import { chainGraph, chainState, titlesHash } from "@/core/job-chains";
import { GraphSchema } from "@/core/workflow";
import { chainJob, expectNothingWritten, NOW, omsFetch, order, originalGraph } from "./helpers/chain-try";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({
  loadPageSpend: async () => ({ spend: new Map<string, number | null>([["TRF01|LP1", 20], ["TRF01|LP2", null]]), fx: 0.01, landing: [{ productCode: "TRF01", lpCode: "LP1", url: "https://pages.test/p/one" }, { productCode: "TRF01", lpCode: "LP2", url: "https://pages.test/p/two" }] }),
}));

import { tryJob } from "@/server/try-run";
import { applyJobChains } from "@/server/job-chains";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const chain = chainOf("zaki-pages-followup")!;
const TITLES = ["اقرا: طلبات صفحات الهبوط بالـOMS لكل منتج", "قارن: تكلفة الطلب الحقيقي لكل صفحة", "بلّغ: أي صفحة ضعيفة وليش", "ناقص: حد «الصفحة الضعيفة» ووين بينكتب التقرير"];
const IDS = ["s1", "s2", "s3", "s4"];
const user = { type: "user" as const, id: "u1" };

let seen: { url: string; method: string }[];
const ORDERS = [
  order("o1", "TRF01", "confirmed", "https://pages.test/p/one?utm_content=1"),
  order("o2", "TRF01", "new", "https://pages.test/p/one"),
  order("o3", "TRF01", "canceled", "https://pages.test/p/one"),
  order("o4", "TRF01", "confirmed", "https://pages.test/p/two?x=1"),
  order("o5", "TRF01", "new", null),
  order("old", "TRF01", "new", "https://pages.test/p/one", "2026-12-01T08:00:00Z"),
];
const deps = (orders = ORDERS) => ({
  exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) },
  adapters: undefined as never,
});

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  seen = [];
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
});

async function tryIt(ds = deps()) {
  const { ADAPTERS } = await import("@/server/piece-adapters");
  return tryJob("zaki-pages-followup", user, { ...ds, adapters: ADAPTERS } as never);
}

describe("the chain (pure)", () => {
  it("is registered once, keeps the old step ids, and recognises exactly the original steps", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "zaki-pages-followup")).toHaveLength(1);
    expect(chain.fromHash).toBe(titlesHash(TITLES));
    const before = originalGraph(TITLES, IDS);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    expect(g.nodes.map((n) => n.id)).toEqual(["start", "s1", "s2", "s3", "s3b", "s4"]);
    expect(g.nodes[0]).toEqual(before.nodes[0]); // the job's own trigger is kept
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "compare", "filter", "sum", "notify"]);
    expect(chainState(chain, g)).toBe("already");
    // an edited job is left alone
    expect(chainState(chain, originalGraph([...TITLES.slice(0, 3), "شي تاني"], IDS) as never)).toBe("changed");
    expect(chainGraph(chain, originalGraph(["x"], ["s1"]) as never)).toBeNull();
  });
  it("what nobody defined is written down", () => {
    expect(chain.undefined).toHaveLength(2);
    expect(g(chain).find((n) => n.id === "s3")!.desc).toContain("ناقص: حد «الصفحة الضعيفة»");
  });
});
const g = (c: typeof chain) => chainGraph(c, originalGraph(TITLES, IDS) as never)!.nodes;

describe("applying it to the job (history kept, mode kept, a new try needed)", () => {
  it("converts once, bumps the version, keeps the number and the mode, adds the object, and leaves a changed job alone", async () => {
    await h.db.workflow.create({ data: { key: "zaki-pages-followup", name: "متابعة", graph: originalGraph(TITLES, IDS), assigneeKey: "claude", number: 41, mode: "viewer", tryOk: true, tryVersion: 1 } });
    const r = await applyJobChains({ type: "system" }, ["zaki-pages-followup"]);
    expect(r).toEqual([{ key: "zaki-pages-followup", state: "converted" }]);
    const wf = rows("workflow")[0]!;
    expect(wf).toMatchObject({ number: 41, mode: "viewer", version: 2 });
    expect(rows("workflowVersion").map((v) => v.version).sort()).toEqual([1, 2]);
    expect(rows("systemObject")).toHaveLength(1);
    // the old try belonged to version 1: «منفّذ» needs a new one (D145)
    expect(wf.tryVersion).not.toBe(wf.version);
    expect(await applyJobChains({ type: "system" }, ["zaki-pages-followup"])).toEqual([{ key: "zaki-pages-followup", state: "already" }]);
    expect(rows("systemObject")).toHaveLength(1);
  });
});

describe("«جرّب»: the real read, the stop, and nothing written", () => {
  it("without the key: the exact sentence «ناقص مفتاح: … — حطّه من الربط ← …», and the try does not pass", async () => {
    delete process.env.OMS_TOKEN;
    await chainJob(h.db, chain, originalGraph(TITLES, IDS));
    await h.db.systemObject.create({ data: { system: "orders", capability: "read", label: "طلبات صفحات الهبوط اليوم لكل منتج", ref: "pages:today" } });
    const r = await tryIt();
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "missing", note: "ناقص مفتاح: مفتاح نظام الطلبات — حطّه من الربط ← الـOMS" });
    expect(r.ok).toBe(false);
    expect(seen).toEqual([]);
    expectNothingWritten(rows);
  });

  it("with the key: reads the day's orders per page, compares with the target, stops at the weak-page word, lists the model's step and shows the notice", async () => {
    await chainJob(h.db, chain, originalGraph(TITLES, IDS));
    await h.db.systemObject.create({ data: { system: "orders", capability: "read", label: "طلبات صفحات الهبوط اليوم لكل منتج", ref: "pages:today" } });
    await h.db.setting.create({ data: { key: "campaign.rules", value: { targetCost: 5 } } });
    const r = await tryIt();
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["s1", "read"], ["s2", "read"], ["s3", "missing"], ["s3b", "queue"], ["s4", "after"]]);
    expect(r.steps[0]!.note).toContain("3 صفحة");
    expect(r.steps[0]!.note).toContain("تكلفة الطلب معروفة لـ1");
    expect(r.steps[1]!.note).toContain("(5)");
    expect(r.steps[2]!.note).toBe("ناقص: حد «الصفحة الضعيفة» (الشرط على حقل costPerOrder، مثلاً costPerOrder > رقم) — اكتبه بالخطوة");
    expect(r.ok).toBe(false); // a try with a missing word does not open the door to «منفّذ»
    // ZERO outbound writes: only GETs to the orders door, nothing else
    expect(seen.length).toBeGreaterThan(0);
    for (const s of seen) expect(s).toMatchObject({ method: "GET" });
    expectNothingWritten(rows);
  });

  it("once the owner types the word, the try passes: the weak pages go to the model's step (queued, not sent), the notice is only shown, still nothing written", async () => {
    await chainJob(h.db, chain, originalGraph(TITLES, IDS));
    await h.db.systemObject.create({ data: { system: "orders", capability: "read", label: "طلبات صفحات الهبوط اليوم لكل منتج", ref: "pages:today" } });
    await h.db.setting.create({ data: { key: "campaign.rules", value: { targetCost: 5 } } });
    const wf = rows("workflow")[0]!;
    wf.graph = { ...wf.graph, nodes: wf.graph.nodes.map((n: any) => (n.id === "s3" ? { ...n, slots: { cond: "costPerOrder > 5" } } : n)) };
    const r = await tryIt();
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["s1", "read"], ["s2", "read"], ["s3", "read"], ["s3b", "queue"], ["s4", "after"]]);
    expect(r.steps[3]!.note).toContain("كان رح يروح لـ");
    expect(r.ok).toBe(true);
    for (const s of seen) expect(s.method).toBe("GET");
    expectNothingWritten(rows);
  });

  it("customer data never appears: the report notes carry only counts, and a phone-like page address is dropped", async () => {
    await chainJob(h.db, chain, originalGraph(TITLES, IDS));
    await h.db.systemObject.create({ data: { system: "orders", capability: "read", label: "طلبات صفحات الهبوط اليوم لكل منتج", ref: "pages:today" } });
    const r = await tryIt(deps([order("o1", "TRF01", "new", "https://pages.test/p/0791234567/x")]));
    expect(JSON.stringify(r)).not.toMatch(/0791234567/);
  });
});
