/**
 * T8 · D161 — the 16 seeded jobs (`SEED_WORKFLOWS`) as chains of pieces, on the REAL seed drawings (no placeholders: these titles are already public): each is recognised as the original, converts to a valid drawing that keeps its
 * old step ids and its trigger, plans as designed (who does each step), and «جرّب» on mocked clients reports the steps with nothing written, sent or called. No number of the rules is written in any chain.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS } from "@/core/job-chains/index";
import { seedChains } from "@/core/job-chains/seed-jobs";
import { chainGraph, chainState, titlesHash } from "@/core/job-chains";
import { GraphSchema, SEED_WORKFLOWS } from "@/core/workflow";
import { stepOrder } from "@/core/workflow-pure";
import { chainJob, expectNothingWritten, NOW, omsFetch, planOf } from "./helpers/chain-try";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({ loadPageSpend: async () => null }));
vi.mock("@/server/site-reads", () => ({ readRunTableToday: async () => null, readRepliesLast: async () => null, DAY_NUMBERS: [["spend", "الصرف"], ["ordersIn", "الطلبات"], ["confirmed", "المؤكد"], ["delivered", "المُسلَّم"]], todayKey: () => "2026-12-03" }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: { spend: 120.5, ordersIn: 9, confirmed: null, delivered: 4 }, avg7: {}, prev: {} }, products: [] }) }));

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;

/** What each seeded job is planned as (step · mode · who) and what «جرّب» reports (step · kind), reviewed by hand. */
const EXPECT: Record<string, { plan: [string, string, string | null][]; kinds: [string, string][] }> = {
  "daily-check": { plan: [["read", "site", null], ["check", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "read"], ["check", "queue"], ["notify", "after"]] },
  "night-round": { plan: [["read", "handoff", "claude"], ["judge", "handoff", "claude"], ["pause", "handoff", "claude"], ["gate", "handoff", null], ["scale", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "queue"], ["judge", "after"], ["pause", "after"], ["gate", "after"], ["scale", "after"], ["notify", "after"]] },
  "product-tests": { plan: [["read", "handoff", "claude"], ["judge", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "queue"], ["judge", "after"], ["notify", "after"]] },
  "video-collection": { plan: [["read", "handoff", "owner"], ["push", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "missing"], ["push", "queue"], ["notify", "after"]] },
  "team-round": { plan: [["read", "handoff", "claude"], ["tasks", "handoff", "claude"]], kinds: [["read", "queue"], ["tasks", "after"]] },
  "manager-comment": { plan: [["numbers", "site", null], ["write", "handoff", "claude"], ["notify", "handoff", "owner"]], kinds: [["numbers", "read"], ["write", "queue"], ["notify", "after"]] },
  "review-fixes": { plan: [["read", "handoff", "claude"], ["draft", "handoff", "claude"], ["person", "handoff", "owner"]], kinds: [["read", "queue"], ["draft", "after"], ["person", "after"]] },
  "hermes-requests": { plan: [["task", "handoff", "claude"], ["hermes", "handoff", "hermes"], ["notify", "site", null]], kinds: [["task", "queue"], ["hermes", "after"], ["notify", "after"]] },
  "tinnitus-experiment": { plan: [["track", "handoff", "claude"], ["verdict", "handoff", "claude"], ["notify", "site", null]], kinds: [["track", "queue"], ["verdict", "after"], ["notify", "after"]] },
  "leak-plan": { plan: [["read", "site", null], ["report", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "read"], ["report", "queue"], ["notify", "after"]] },
  "basha-parcels": { plan: [["read", "handoff", "claude"], ["list", "handoff", "claude"]], kinds: [["read", "queue"], ["list", "after"]] },
  "breakeven-refresh": { plan: [["calc", "handoff", "claude"], ["gate", "handoff", null]], kinds: [["calc", "queue"], ["gate", "after"]] },
  "shipments-check": { plan: [["read", "handoff", "claude"], ["flag", "handoff", "claude"]], kinds: [["read", "queue"], ["flag", "after"]] },
  "stock-alerts": { plan: [["read", "handoff", "claude"], ["compare", "handoff", "claude"], ["notify", "site", null]], kinds: [["read", "queue"], ["compare", "after"], ["notify", "after"]] },
  "girls-training": { plan: [["muse", "handoff", "muse"], ["notify", "site", null]], kinds: [["muse", "queue"], ["notify", "after"]] },
  "one-off-verdicts": { plan: [["read", "site", null], ["verdict", "handoff", "claude"]], kinds: [["read", "read"], ["verdict", "queue"]] },
};
const seedOf = (key: string) => SEED_WORKFLOWS.find((s) => s.key === key)!;

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
});

describe("the seeded jobs as chains (pure)", () => {
  it("every seeded job has exactly one chain, and the hash is the hash of its real original steps", () => {
    expect(seedChains.map((c) => c.key).sort()).toEqual(SEED_WORKFLOWS.map((s) => s.key).sort());
    for (const c of seedChains) {
      expect(JOB_CHAINS.filter((x) => x.key === c.key)).toHaveLength(1);
      const titles = stepOrder(seedOf(c.key).graph).filter((n) => n.type !== "trigger").map((n) => n.label);
      expect(c.fromHash, c.key).toBe(titlesHash(titles));
      expect(chainState(c, seedOf(c.key).graph), c.key).toBe("convert");
    }
  });

  it("converts to a valid drawing that keeps the trigger and every old step id (a dropped one is said), and then reads as already converted", () => {
    for (const c of seedChains) {
      const before = seedOf(c.key).graph;
      const g = chainGraph(c, before)!;
      expect(GraphSchema.safeParse(g).success, c.key).toBe(true);
      expect(g.nodes[0], c.key).toEqual(before.nodes[0]);
      const ids = g.nodes.map((n) => n.id);
      for (const old of before.nodes.map((n) => n.id)) expect(ids, `${c.key}: ${old}`).toContain(old);
      expect(chainState(c, g), c.key).toBe("already");
    }
  });

  it("no number of the rules is written in any chain, and nothing that names a customer", () => {
    for (const c of seedChains) {
      const text = JSON.stringify(c.steps.map((s) => [s.desc ?? "", s.gap ?? "", JSON.stringify(s.slots ?? {}).replace(/"dur":"[^"]*"/g, "")]));
      expect(text, c.key).not.toMatch(/\d/);
    }
  });
});

describe("the plan and «جرّب» of every seeded job", () => {
  for (const c of seedChains) {
    it(`${c.key}: plan as designed, step report, nothing written or called`, async () => {
      const e = EXPECT[c.key]!;
      const plan = await planOf(c, seedOf(c.key).graph as never);
      expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual(e.plan);
      await chainJob(h.db, c, seedOf(c.key).graph as never);
      const seen: { url: string; method: string }[] = [];
      const r = await tryJob(c.key, { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch([], seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });
      expect(r.steps.map((x) => [x.id, x.kind])).toEqual(e.kinds);
      for (const x of seen) expect(x).toMatchObject({ method: "GET" });
      expect(r.steps.some((x) => x.kind === "would")).toBe(false);
      expectNothingWritten(rows);
    });
  }
});

describe("the approval gates", () => {
  it("night-round: the scale step comes only after the owner's approval, and stopping is a proposal, never the site's own move", async () => {
    const c = seedChains.find((x) => x.key === "night-round")!;
    const plan = await planOf(c, seedOf(c.key).graph as never);
    const ids = plan.map((p) => p.node.id);
    expect(ids.indexOf("gate")).toBeLessThan(ids.indexOf("scale"));
    for (const p of plan.filter((x) => x.node.permission === "yellow")) expect(p.mode, p.node.id).toBe("handoff");
  });
  it("breakeven-refresh ends at the owner's approval of the change to the rules; review-fixes leaves the appeal to a person", async () => {
    const b = seedChains.find((x) => x.key === "breakeven-refresh")!;
    expect(b.steps.at(-1)!.piece).toBe("approve");
    const r = seedChains.find((x) => x.key === "review-fixes")!;
    expect(r.steps.at(-1)).toMatchObject({ id: "person", doer: { key: "owner" } });
  });
  it("the missing places are stops with their own sentence: manager-comment asks whom to send to and on which app", async () => {
    const c = seedChains.find((x) => x.key === "manager-comment")!;
    expect(c.steps.find((s) => s.id === "notify")!.gap).toContain("لمين");
  });
});
