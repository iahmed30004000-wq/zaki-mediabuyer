/**
 * T8 · #38 sham-orders-round as a chain of pieces. The read of the «ready on the route line» orders stays with Claude (the orders door has no such view); the picking rule and the receiver are blank words that stop with
 * «ناقص: …»; «جرّب» writes and sends nothing, and calls nothing outside.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS, chainOf } from "@/core/job-chains/index";
import { chainGraph, chainState } from "@/core/job-chains";
import { GraphSchema } from "@/core/workflow";
import { chainJob, expectNothingWritten, NOW, omsFetch, planOf, withPlaceholders } from "./helpers/chain-try";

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
const real = chainOf("sham-orders-round")!;
const IDS = ["s1", "s2", "s3", "s4"];
const { chain, graph: before } = withPlaceholders(real, IDS);
let seen: { url: string; method: string }[];

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  seen = [];
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
});

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps the step ids and the job's trigger, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "sham-orders-round")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    expect(g.nodes.map((n) => n.id)).toEqual(["start", "s1", "s2", "s3", "s4"]);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "filter", "msg", "notify"]);
    expect(chainState(chain, g)).toBe("already");
  });
  it("what nobody defined is written down, and no name or figure is in the public chain", () => {
    expect(real.undefined).toHaveLength(3);
    expect(JSON.stringify(real.steps)).not.toMatch(/\d{2,}/);
  });
});

describe("the plan: who does each step and where it stops", () => {
  it("reading goes to Claude; the picking rule and the receiver stop with their own sentences; the notice is the site's", async () => {
    const plan = await planOf(chain, before);
    expect(plan.map((p) => [p.node.id, p.mode])).toEqual([["s1", "handoff"], ["s2", "handoff"], ["s3", "handoff"], ["s4", "site"]]);
    expect((plan[0] as any).assignee).toBe("claude");
    expect((plan[1] as any).reason).toBe("ناقص: معيار اختيار الطلبات اللي بتنبعت (الشرط على حقل من القائمة) — اكتبه بالخطوة");
    expect((plan[2] as any).reason).toBe("ناقص: لمين بتنبعت الطلبات وعلى أي تطبيق — اكتبه بالخطوة");
  });
});

describe("«جرّب»: nothing is written, sent or called", () => {
  it("lists the read as Claude's, the rest after it; no outbound call; the try does not pass", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryJob("sham-orders-round", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch([], seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });
    expect(r.steps.map((s) => [s.id, s.kind])).toEqual([["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s4", "after"]]);
    expect(r.steps[0]!.note).toContain("كان رح يروح لـ");
    expect(r.steps[0]!.note).toContain("ما انبعت شي");
    expect(seen).toEqual([]);
    expectNothingWritten(rows);
    expect(JSON.stringify(r)).not.toMatch(/ناقص مفتاح/); // no site step here needs a key
  });
});
