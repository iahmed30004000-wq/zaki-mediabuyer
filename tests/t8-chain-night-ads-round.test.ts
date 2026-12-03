/**
 * T8 · #37 night-ads-round as a chain of pieces: the pure shape (ids kept, valid drawing), the plan (who does each step, where it stops and with which sentence), and «جرّب» on mocked clients — the step report, zero outbound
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

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const real = chainOf("night-ads-round")!;
const IDS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "s12"];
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
  tryJob("night-ads-round", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps every old step id and the job's trigger, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "night-ads-round")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    const ids = g.nodes.map((n) => n.id);
    for (const old of IDS.filter((i) => !(["s5"] as string[]).includes(i))) expect(ids).toContain(old);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["read", "read", "compare", "act", "act", "compare", "compare", "notify", "approve", "act", "act", "approve", "post"]);
    expect(chainState(chain, g)).toBe("already");
  });
  it("what nobody defined is written down, and no figure is in the public chain", () => {
    expect(real.undefined ?? []).toHaveLength(2);
    expect(real.steps.map((x) => `${x.desc ?? ""} ${x.gap ?? ""}`).join(" ")).not.toMatch(/\d/);
  });
});

describe("the plan: who does each step and where it stops", () => {
  it("matches the design", async () => {
    const plan = await planOf(chain, before);
    expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual([["s1", "handoff", "claude"],["s2", "handoff", "claude"],["s3", "handoff", "claude"],["s4", "handoff", "claude"],["s7", "handoff", "claude"],["s8", "handoff", "claude"],["s9", "handoff", "claude"],["s9b", "site", null],["s12", "handoff", null],["s6", "handoff", "claude"],["s10", "handoff", "claude"],["s11a", "handoff", null],["s11", "handoff", "owner"]]);
    expect((plan.find((p) => p.node.id === "s11") as any).reason).toBe("ناقص: موضوع الإعلانات اللي بينزل فيه التقرير (أي نظام وأي موضوع) — اكتبه بالخطوة");
  });
});

describe("«جرّب»: nothing is written, sent or called", () => {
  it("the step report, no write, GET-only", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt([]);
    expect(r.steps.map((x) => [x.id, x.kind])).toEqual([["s1", "queue"],["s2", "after"],["s3", "after"],["s4", "after"],["s7", "after"],["s8", "after"],["s9", "after"],["s9b", "after"],["s12", "after"],["s6", "after"],["s10", "after"],["s11a", "after"],["s11", "after"]]);

    for (const x of seen) expect(x).toMatchObject({ method: "GET" });
    expectNothingWritten(rows);
  });
  it("approval gate: the yellow step is never the site's before the owner's yes — the try stops at the approval, sends nothing", async () => {
    const plan = await planOf(chain, before);
    const at = plan.findIndex((p) => p.node.piece === "approve");
    expect(at).toBeGreaterThan(-1);
    expect(plan.slice(0, at).filter((p) => p.node.permission === "yellow").every((p) => p.mode === "handoff")).toBe(true); // never the site's own before the yes
    await chainJob(h.db, chain, before);
    const r = await tryIt();
    const stop = r.steps.findIndex((x) => x.kind === "approval" || x.kind === "after");
    expect(stop).toBeGreaterThan(-1);
    expect(r.steps.slice(stop).every((x) => x.kind === "approval" || x.kind === "after" || x.kind === "missing")).toBe(true);
    expect(r.steps.some((x) => x.kind === "would")).toBe(false);
    expectNothingWritten(rows);
  });

});

