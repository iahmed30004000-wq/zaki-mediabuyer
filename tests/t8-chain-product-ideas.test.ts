/**
 * T8 · #36 product-ideas as a chain of pieces: the pure shape (ids kept, valid drawing), the plan (who does each step, where it stops and with which sentence), and «جرّب» on mocked clients — the step report, zero outbound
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
const real = chainOf("product-ideas")!;
const IDS = ["muse-1", "muse-2", "muse-3", "claude-x", "pick", "rnd", "post", "friday"];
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
  tryJob("product-ideas", { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch(orders, seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });

describe("the chain (pure)", () => {
  it("is registered once with its real hash, keeps every old step id and the job's trigger, and is a valid drawing", () => {
    expect(JOB_CHAINS.filter((c) => c.key === "product-ideas")).toHaveLength(1);
    expect(real.fromHash).toMatch(/^[0-9a-f]{64}$/);
    expect(chainState(chain, before as never)).toBe("convert");
    const g = chainGraph(chain, before as never)!;
    expect(GraphSchema.safeParse(g).success).toBe(true);
    const ids = g.nodes.map((n) => n.id);
    for (const old of IDS.filter((i) => !([] as string[]).includes(i))) expect(ids).toContain(old);
    expect(g.nodes[0]).toEqual(before.nodes[0]);
    expect(g.nodes.filter((n) => n.piece).map((n) => n.piece)).toEqual(["search", "search", "search", "score", "search", "dedupe", "top", "deep", "approve", "post", "rows", "sum"]);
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
    expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual([["muse-1", "handoff", "muse"],["muse-2", "handoff", "muse"],["muse-3", "handoff", "muse"],["muse-3b", "handoff", "muse"],["claude-x", "handoff", "claude"],["dedupe", "handoff", "claude"],["pick", "handoff", "claude"],["rnd", "handoff", "claude"],["post-ok", "handoff", null],["post", "handoff", "owner"],["post-sheet", "handoff", "claude"]]);
    expect((plan.find((p) => p.node.id === "post") as any).reason).toBe("ناقص: الموضوع اللي بتنزل فيه الفكرة (أي نظام وأي موضوع) — اكتبه بالخطوة");
  });
});

describe("«جرّب»: nothing is written, sent or called", () => {
  it("the step report, no write, GET-only", async () => {
    await chainJob(h.db, chain, before);
    const r = await tryIt([]);
    expect(r.steps.map((x) => [x.id, x.kind])).toEqual([["muse-1", "queue"],["muse-2", "after"],["muse-3", "after"],["muse-3b", "after"],["claude-x", "after"],["dedupe", "after"],["pick", "after"],["rnd", "after"],["post-ok", "after"],["post", "after"],["post-sheet", "after"]]);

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

});

