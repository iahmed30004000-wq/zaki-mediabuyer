/**
 * T8 · D161 — the Muse jobs (#50–73) as chains of pieces. Their real titles live in production only, so every job here is built from PLACEHOLDER titles with the real step ids (the real hash is checked by shape and by the live
 * conversion on deploy). For each: the drawing is valid, keeps the trigger and every old step id (a dropped one is said), plans as designed (the site reads what it can about itself, Muse does the research and the writing, every
 * «ناقص» is a stop with its own sentence), «جرّب» reports the steps with nothing written, sent or called, and anything that publishes or messages waits behind an approval.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JOB_CHAINS } from "@/core/job-chains/index";
import { museChains } from "@/core/job-chains/muse-jobs";
import { chainGraph, chainState } from "@/core/job-chains";
import { GraphSchema } from "@/core/workflow";
import { chainJob, expectNothingWritten, NOW, omsFetch, planOf, withPlaceholders } from "./helpers/chain-try";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, numbers: [] as { from: string; to: string }[], tables: [] as unknown[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", async () => ({ appOrigin: () => "https://x.test", omsLinked: () => true, omsBaseUrl: () => process.env.OMS_BASE_URL ?? null, omsToken: () => process.env.OMS_TOKEN ?? null }));
vi.mock("@/server/page-numbers", () => ({ loadPageSpend: async () => null }));
vi.mock("@/lib/run-table", () => ({ loadRunTable: async (q: unknown) => { h.tables.push(q); return { demo: false, counts: { done: 3, broke: 1 }, rows: [{ state: "broke", name: "مهمة", number: 1, broke: "وقفت" }] }; } }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async (q: { from: string; to: string }) => { h.numbers.push(q); return { demo: false, totals: { current: { spend: 120.5, ordersIn: 9, confirmed: null, delivered: 4 }, avg7: {}, prev: {} }, products: [] }; } }));
vi.mock("@/server/site-reads", async (orig) => ({ ...(await orig<typeof import("@/server/site-reads")>()), readRepliesLast: async () => ({ unanswered: 4, firstResponseMin: 12, measuredAt: null }) }));

import { tryJob } from "@/server/try-run";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;

/** The real step ids of each job, how it plans (step · mode · who) and what «جرّب» reports (step · kind) — reviewed by hand. */
const EXPECT: Record<string, { ids: string[]; plan: [string, string, string | null][]; kinds: [string, string][] }> = {
  "muse-product-ideas": { ids: ["s1", "s2", "s3", "s4"], plan: [["s4", "handoff", "owner"], ["s1", "handoff", "muse"], ["s3", "handoff", "muse"]], kinds: [["s4", "missing"], ["s1", "queue"], ["s3", "after"]] },
  "muse-morning-brief": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "site", null], ["s2", "site", null], ["s3", "handoff", "muse"], ["s4", "handoff", "muse"], ["s4b", "site", null]], kinds: [["s1", "read"], ["s2", "read"], ["s3", "queue"], ["s4", "after"], ["s4b", "after"]] },
  "muse-laith-production-card": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "handoff", null], ["s4", "handoff", "owner"]], kinds: [["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s3b", "after"], ["s4", "after"]] },
  "muse-meta-library-research": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"]] },
  "muse-night-summary": { ids: ["s1", "s2", "s3"], plan: [["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "site", null]], kinds: [["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s3b", "after"]] },
  "muse-insta-trends": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"]] },
  "muse-tiktok-top-ads": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"]] },
  "muse-confirm-team-followup": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "site", null], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s4", "handoff", "owner"]], kinds: [["s1", "read"], ["s2", "queue"], ["s3", "after"], ["s4", "after"]] },
  "muse-vara-influencers": { ids: ["s1", "s2", "s3", "s4", "s5"], plan: [["s5", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3", "handoff", null], ["s4", "handoff", "muse"], ["s4b", "site", null]], kinds: [["s5", "missing"], ["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s4", "after"], ["s4b", "after"]] },
  "muse-china-meta-hunt": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"]] },
  "muse-facebook-pages-content": { ids: ["s1", "s2", "s3", "s4"], plan: [["s4", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", null], ["s3", "site", null]], kinds: [["s4", "missing"], ["s1", "queue"], ["s2", "after"], ["s3", "after"]] },
  "muse-shipping-followup": { ids: ["s1", "s2", "s3", "s4", "s5"], plan: [["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "site", null], ["s5", "handoff", "owner"], ["s4", "handoff", "muse"]], kinds: [["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s3b", "after"], ["s5", "after"], ["s4", "after"]] },
  "muse-girls-training-video": { ids: ["s1", "s2", "s3", "s4"], plan: [["s4", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "site", null]], kinds: [["s4", "missing"], ["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s3b", "after"]] },
  "muse-suppliers-factories": { ids: ["s1"], plan: [["s1", "handoff", "owner"]], kinds: [["s1", "missing"]] },
  "muse-girls-replies-check": { ids: ["s1", "s2", "s3", "s4"], plan: [["s4", "handoff", "owner"], ["s1", "site", null], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "site", null]], kinds: [["s4", "missing"], ["s1", "read"], ["s2", "queue"], ["s3", "after"], ["s3b", "after"]] },
  "muse-market-bulletin": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s2b", "handoff", null], ["s2c", "handoff", "owner"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"], ["s2b", "after"], ["s2c", "after"]] },
  "muse-seha-plus-group": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s2b", "handoff", "muse"]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"], ["s2b", "after"]] },
  "muse-replies-team-watch": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "site", null], ["s2", "handoff", "muse"], ["s3", "handoff", "muse"], ["s3b", "site", null]], kinds: [["s1", "read"], ["s2", "queue"], ["s3", "after"], ["s3b", "after"]] },
  "muse-girls-evening-message": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "site", null], ["s2", "handoff", "muse"], ["s3", "handoff", null], ["s4", "handoff", "owner"]], kinds: [["s1", "read"], ["s2", "queue"], ["s3", "after"], ["s4", "after"]] },
  "muse-influencers-report": { ids: ["s1", "s2", "s3"], plan: [["s3", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s2b", "site", null]], kinds: [["s3", "missing"], ["s1", "queue"], ["s2", "after"], ["s2b", "after"]] },
  "muse-girls-orders-followup": { ids: ["s1"], plan: [["s1", "handoff", "owner"]], kinds: [["s1", "missing"]] },
  "muse-messages-campaign-replies": { ids: ["s1", "s2", "s3", "s4"], plan: [["s1", "handoff", "muse"], ["s2", "site", null], ["s3", "handoff", "muse"], ["s4", "site", null]], kinds: [["s1", "queue"], ["s2", "after"], ["s3", "after"], ["s4", "after"]] },
  "muse-test-video-links": { ids: ["s1", "s2", "s3", "s4"], plan: [["s4", "handoff", "owner"], ["s1", "handoff", "muse"], ["s2", "handoff", "muse"], ["s3b", "handoff", null], ["s3", "handoff", "owner"]], kinds: [["s4", "missing"], ["s1", "queue"], ["s2", "after"], ["s3b", "after"], ["s3", "after"]] },
  "muse-google-session-pulse": { ids: ["s1", "s2"], plan: [["s1", "handoff", "muse"], ["s2", "site", null]], kinds: [["s1", "queue"], ["s2", "after"]] },
};
/** Old steps that no longer exist as pieces (said in the notes): the replies job's last «ناقص» was a note about what the site cannot do. */
const DROPPED: Record<string, string[]> = { "muse-replies-team-watch": ["s4"] };

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.numbers.length = 0;
  h.tables.length = 0;
  await h.db.actor.create({ data: { key: "claude", name: "Claude الرئيسي", kind: "agent", thinks: true } });
  process.env.OMS_BASE_URL = "https://oms.test";
  process.env.OMS_TOKEN = "t-not-real";
  process.env.REPLIES_BASE_URL = "https://replies.test";
  process.env.REPLIES_TOKEN = "t-not-real";
});

const built = (key: string) => withPlaceholders(museChains.find((c) => c.key === key)!, EXPECT[key]!.ids);
const tryIt = async (key: string, seen: { url: string; method: string }[]) =>
  tryJob(key, { type: "user", id: "u1" }, { exec: { cfg: { allow: [], n8nSecret: null, n8nBase: null } as never, now: () => NOW, resolve: async () => ["93.184.216.34"], fetch: omsFetch([], seen) }, adapters: (await import("@/server/piece-adapters")).ADAPTERS as never });

describe("the Muse chains (pure)", () => {
  it("all 24 jobs (#50–73) are in the registry once, each with a real 64-hex hash", () => {
    expect(museChains.map((c) => c.key).sort()).toEqual(Object.keys(EXPECT).sort());
    expect(museChains).toHaveLength(24);
    for (const c of museChains) {
      expect(JOB_CHAINS.filter((x) => x.key === c.key), c.key).toHaveLength(1);
      expect(c.fromHash, c.key).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("each converts to a valid drawing that keeps the trigger and every old step id (but the said dropped one), and then reads as converted", () => {
    for (const key of Object.keys(EXPECT)) {
      const { chain, graph: before } = built(key);
      expect(chainState(chain, before as never), key).toBe("convert");
      const g = chainGraph(chain, before as never)!;
      expect(GraphSchema.safeParse(g).success, key).toBe(true);
      expect(g.nodes[0], key).toEqual(before.nodes[0]);
      const ids = g.nodes.map((n) => n.id);
      for (const old of EXPECT[key]!.ids.filter((i) => !(DROPPED[key] ?? []).includes(i))) expect(ids, `${key}: ${old}`).toContain(old);
      expect(chainState(chain, g), key).toBe("already");
    }
  });

  it("no figure, price, name or customer thing is written in the public chains; every blank is a stop that says «ناقص:» ", async () => {
    for (const c of museChains) {
      const text = JSON.stringify(c.steps.map((s) => [s.desc ?? "", s.gap ?? "", JSON.stringify(s.slots ?? {}).replace(/"dur":"[^"]*"/g, "").replace(/آخر 7 أيام/g, "")]));
      expect(text, c.key).not.toMatch(/\d/);
    }
    for (const key of Object.keys(EXPECT)) {
      const { chain, graph } = built(key);
      const plan = await planOf(chain, graph);
      for (const p of plan.filter((x) => (x.node.desc ?? "").startsWith("ناقص:"))) expect((p as any).reason, `${key}/${p.node.id}`).toMatch(/^ناقص: /);
    }
  });

  it("the two jobs nobody defined are exactly one stop each and nothing else", () => {
    for (const key of ["muse-suppliers-factories", "muse-girls-orders-followup"]) {
      const c = museChains.find((x) => x.key === key)!;
      expect(c.steps).toHaveLength(1);
      expect(c.steps[0]!.gap).toBeTruthy();
    }
  });

  it("the Friday harvest that the owner switched off stays off", () => {
    const c = museChains.find((x) => x.key === "muse-product-ideas")!;
    const g = chainGraph(...(((): [typeof c, never] => { const b = built("muse-product-ideas"); return [b.chain, b.graph as never]; })()))!;
    expect(g.nodes.find((n) => n.id === "s2")).toMatchObject({ disabled: true });
  });
});

describe("the plan and «جرّب» of every Muse job", () => {
  for (const key of Object.keys(EXPECT)) {
    it(`${key}: plan as designed, step report, nothing written or called`, async () => {
      const e = EXPECT[key]!;
      const { chain, graph } = built(key);
      const plan = await planOf(chain, graph);
      expect(plan.map((p) => [p.node.id, p.mode, (p as any).assignee ?? null])).toEqual(e.plan);
      await chainJob(h.db, chain, graph);
      const seen: { url: string; method: string }[] = [];
      const r = await tryIt(key, seen);
      expect(r.steps.map((x) => [x.id, x.kind])).toEqual(e.kinds);
      for (const x of seen) expect(x).toMatchObject({ method: "GET" });
      expect(r.steps.some((x) => x.kind === "would")).toBe(false);
      expectNothingWritten(rows);
    });
  }
});

describe("approvals and the site's own reads", () => {
  it("anything that publishes (a yellow piece) comes after an approval, and the yellow ones before it are never the site's own move", async () => {
    let checked = 0;
    for (const key of Object.keys(EXPECT)) {
      const { chain, graph } = built(key);
      const plan = await planOf(chain, graph);
      const at = plan.findIndex((p) => p.node.piece === "approve");
      const sends = plan.map((p, i) => ({ p, i })).filter(({ p }) => p.node.permission === "yellow");
      for (const { i, p } of sends) {
        expect(at, `${key}/${p.node.id}`).toBeGreaterThan(-1);
        expect(at, `${key}/${p.node.id}`).toBeLessThan(i);
        checked++;
      }
      for (const p of plan.slice(0, at === -1 ? 0 : at).filter((x) => x.node.permission === "yellow")) expect(p.mode, `${key}/${p.node.id}`).toBe("handoff");
    }
    expect(checked).toBe(3);
  });

  it("the morning brief reads YESTERDAY's numbers and run table from the site itself (the day before the clock's today), no model in between", async () => {
    const { chain, graph } = built("muse-morning-brief");
    await chainJob(h.db, chain, graph);
    const r = await tryIt("muse-morning-brief", []);
    const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "read" });
    expect(r.steps[0]!.note).toContain("أرقام مبارح:");
    expect(r.steps[1]!.note).toContain("جدول مبارح:");
    expect(h.numbers.length).toBeGreaterThan(0);
    for (const q of h.numbers) expect(q.from).toBe(day(-1));
    expect(h.tables).toEqual([{ tr: "yesterday" }]);
  });

  it("the replies capacity is the site's own reading: with no replies key saved it stops with the exact key sentence", async () => {
    delete process.env.REPLIES_TOKEN;
    const { chain, graph } = built("muse-replies-team-watch");
    await chainJob(h.db, chain, graph);
    const r = await tryIt("muse-replies-team-watch", []);
    expect(r.steps[0]).toMatchObject({ id: "s1", kind: "missing", note: "ناقص مفتاح: مفتاح نظام الردود — حطّه من الربط ← نظام الردود" });
    expect(r.ok).toBe(false);
  });
});
