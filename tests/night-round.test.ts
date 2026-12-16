/**
 * The night round (v6 · P10): from the rows to the verdicts to the proposals. The database, the rules and the change service are doubles; what is proven
 * is what the round reads, which verdicts it takes, and what it proposes — and that it proposes nothing it should not (stale data, no signal, a foreign currency).
 * «Now» is 00:40 Amman on 2026-11-23, inside a 00:35 night round.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CampaignRules } from "@/core/rules-v2";
import { DEFAULT_RULES } from "@/core/rules-v2";

const NOW = new Date("2026-11-22T21:40:00Z");
const s = vi.hoisted(() => ({
  rules: null as unknown as CampaignRules,
  fresh: true,
  accounts: [] as Record<string, unknown>[],
  insights: [] as Record<string, unknown>[],
  orders: [] as Record<string, unknown>[],
  history: [] as Record<string, unknown>[],
  counts: [] as Record<string, unknown>[],
  done: false,
  alerts: [] as Record<string, unknown>[],
  ruleRuns: [] as Record<string, unknown>[],
  recentRun: false,
  proposals: [] as Record<string, unknown>[],
  scaleCalls: 0,
  groupRound: false as unknown,
  groupRan: 0,
  groupFails: false,
  audits: [] as string[],
  requests: [] as Record<string, unknown>[],
  kinds: {} as Record<string, string>,
  groupRules: null as unknown,
  objects: { ad: {}, adset: {}, campaigns: [] } as { ad: Record<string, unknown>; adset: Record<string, unknown>; campaigns: Record<string, unknown>[] },
}));

vi.mock("@/server/db", () => ({
  db: {
    adAccount: { findMany: async () => s.accounts },
    insightDaily: { findMany: async () => s.insights },
    attributedOrder: { findMany: async () => s.orders, groupBy: async () => s.counts },
    changeItem: { findMany: async () => s.history },
    jobRun: { findFirst: async () => (s.done ? { id: "j" } : null) },
    alert: { findFirst: async () => (s.alerts.length ? s.alerts[0] : null), create: async ({ data }: { data: Record<string, unknown> }) => void s.alerts.push(data) },
    ruleRun: { findFirst: async () => (s.recentRun ? { id: "r" } : null), create: async ({ data }: { data: Record<string, unknown> }) => void s.ruleRuns.push(data) },
    ad: { findUnique: async () => s.objects.ad },
    adSet: { findUnique: async () => s.objects.adset },
    campaign: { findMany: async () => s.objects.campaigns },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "campaign.kind" ? s.kinds : k === "group.rules" ? s.groupRules : k === "group.round" ? s.groupRound : 0.01) }));
vi.mock("@/server/rules", () => ({ getRules: async () => ({ rules: s.rules }) }));
vi.mock("@/server/changes", () => ({ propose: async (p: Record<string, unknown>) => (s.proposals.push(p), { id: `cs${s.proposals.length}`, state: "executed" }) }));
vi.mock("@/server/approvals", () => ({ requestApproval: async (i: Record<string, unknown>) => (s.requests.push(i), { created: true, approval: {}, delivery: "site_only" }) }));
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ id: "n1", created: true }), dispatchNotification: async () => ({ delivered: false }) }));
vi.mock("@/agents/monitor", () => ({ explainSafety: async () => undefined }));
vi.mock("@/jobs/runner", () => ({ lastSuccess: async () => (s.fresh ? new Date(NOW.getTime() - 35 * 60_000) : null) }));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string) => void s.audits.push(action) }));
vi.mock("@/jobs/group-run", () => ({
  runGroups: async () => {
    s.groupRan++;
    if (s.groupFails) throw new Error("boom");
    return { gate: null, judged: 2, raised: 0, waiting: 1, reverted: 0, stopRequests: 0, skipped: 0, left: 0, replaced: 0, replacedTrial: 0 };
  },
}));
vi.mock("@/jobs/scale-run", () => ({ runScale: async () => (s.scaleCalls++, { adsets: 0 }) }));

import { itemsFor, planNight, runNight } from "@/jobs/night-round";

const DAY = ["2026-11-20", "2026-11-21", "2026-11-22"];
const ad = (metaId: string, over: Record<string, unknown> = {}) => ({ metaId, name: `CR-${metaId}`, status: "ACTIVE", startTime: null, createdAt: new Date("2026-10-01T00:00:00Z"), ...over });
const adset = (ads: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({ metaId: "AS1", name: "BROAD_1", status: "ACTIVE", dailyBudget: 30, startTime: new Date("2026-10-01T00:00:00Z"), createdAt: new Date("2026-10-01T00:00:00Z"), ads, ...over });
const account = (adsets: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({ metaId: "act_1", currency: "USD", campaigns: [{ status: "ACTIVE", productCode: "TRF01", startTime: null, dailyBudget: null, adsets }], ...over });
const spend = (adId: string, amount: number, purchases = 0) => DAY.map((d) => ({ objectId: adId, date: new Date(`${d}T00:00:00Z`), spend: amount, purchases }));
/** an OMS order at 00:30 Amman of `day` (that is 21:30 UTC of the day before) */
const orderAtMidnight = (adId: string, day: string) => ({ adId, createdAtOms: new Date(new Date(`${day}T00:30:00+03:00`).getTime()) });

beforeEach(() => {
  Object.assign(s, { groupRules: null, rules: { ...DEFAULT_RULES, breakeven: { TRF01: 5 } }, fresh: true, accounts: [], insights: [], orders: [], history: [], counts: [], done: false, alerts: [], ruleRuns: [], recentRun: false, proposals: [], requests: [], scaleCalls: 0, groupRound: false, groupRan: 0, groupFails: false, audits: [], kinds: {}, objects: { ad: {}, adset: {}, campaigns: [] } });
});

describe("what the round refuses to decide on", () => {
  it("stale data (or an OMS that never really pulled): no verdict, and the sentence says why (R-06 · R-07)", async () => {
    s.fresh = false;
    s.accounts = [account([adset([ad("AD1"), ad("AD2")])])];
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.gate).toContain("ما في سحب ناجح");
    expect(p.gate).not.toContain("؟");
  });
  it("R-01: nobody tells us the sales of the ads (no OMS ad ids, no pixel purchases) → nothing is judged, nothing is «zero orders»", async () => {
    s.accounts = [account([adset([ad("AD1"), ad("AD2")])])];
    s.insights = [...spend("AD1", 20), ...spend("AD2", 20)];
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.held.some((h) => h.targetId === "AS1" && h.why.includes("ما بنحكم"))).toBe(true);
  });
  it("R-17: an account in another currency is held whole", async () => {
    s.accounts = [account([adset([ad("AD1")])], { currency: "JOD" })];
    s.insights = spend("AD1", 20);
    s.orders = DAY.map((d) => orderAtMidnight("AD1", d));
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.held[0]).toMatchObject({ targetId: "act_1", level: "account" });
  });
  it("R-10: a product whose break-even he did not type is not judged", async () => {
    s.rules = { ...DEFAULT_RULES };
    s.accounts = [account([adset([ad("AD1")])])];
    s.insights = spend("AD1", 20);
    s.orders = DAY.map((d) => orderAtMidnight("AD1", d));
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.held.some((h) => h.why.includes("TRF01"))).toBe(true);
  });
});

describe("what the round decides", () => {
  it("three days above the break-even on the OMS's orders: the ad set stops, its ads are not judged one by one", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 5 }, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 1 } };
    s.accounts = [account([adset([ad("AD1"), ad("AD2")])])];
    s.insights = [...spend("AD1", 10), ...spend("AD2", 10)];
    s.orders = DAY.map((d) => orderAtMidnight("AD1", d));
    const p = await planNight(NOW);
    expect(p.decisions.map((d) => [d.rule, d.targetId])).toEqual([["adset_above_breakeven", "AS1"]]);
  });
  it("R-14: an order at 00:30 Amman belongs to THAT Amman day, not the UTC day before", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 5 }, adsetPauseDays: 1, judgeDays: 1 };
    s.accounts = [account([adset([ad("AD1")])])];
    s.insights = spend("AD1", 20);
    // 8 orders at 00:30 on each day: 2.5$ each, below 5$ — only if they land on their own Amman day (in UTC the last day would show no sale at all)
    s.orders = DAY.flatMap((d) => Array.from({ length: 8 }, () => orderAtMidnight("AD1", d)));
    expect((await planNight(NOW)).decisions).toEqual([]);
  });
  it("B7c: the night's SAFETY stop stays on in a country whose group rules are on (the group rules add to it, they never take it away)", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 5 }, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 1 } };
    s.insights = [...spend("AD1", 10), ...spend("AD2", 10)];
    s.orders = DAY.map((d) => orderAtMidnight("AD1", d));
    s.groupRules = { countries: { SY: { enabled: true } } };
    s.accounts = [account([adset([ad("AD1"), ad("AD2")])], { market: "SY" })];
    expect((await planNight(NOW)).decisions.map((d) => d.rule)).toContain("adset_above_breakeven");
    s.accounts = [account([adset([ad("AD1"), ad("AD2")])], { market: "JO" })];
    expect((await planNight(NOW)).decisions.map((d) => d.rule)).toContain("adset_above_breakeven");
  });
  it("the ads of an ad set that stays: the worst spender goes first, and the last active one is judged too — as a verdict the round may only turn into a request (step 13)", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 50 }, adsetPauseDays: 9, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 5 } };
    // AD3 is paused but sold (so the OMS does name this account's ads); AD1 and AD2 are the two active ones and neither sold
    s.accounts = [account([adset([ad("AD1"), ad("AD2"), ad("AD3", { status: "PAUSED" })])])];
    s.insights = [...spend("AD1", 10), ...spend("AD2", 12)];
    s.orders = DAY.map((d) => orderAtMidnight("AD3", d));
    const p = await planNight(NOW);
    expect(p.decisions.map((d) => [d.targetId, d.scope])).toEqual([["AD2", "ad"], ["AD1", "campaign"]]);
    expect(p.held.some((h) => h.targetId === "AD1")).toBe(false);
  });
  it("D228: a message campaign is never judged «no sale» by orders (its orders are the replies system's): held, no proposal — the same ads in a normal campaign are judged", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 50 }, adsetPauseDays: 9, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 5 } };
    const build = (camp: Record<string, unknown>) => {
      const a = account([adset([ad("AD1"), ad("AD2"), ad("AD3", { status: "PAUSED" })])]);
      Object.assign((a.campaigns as Record<string, unknown>[])[0]!, { metaId: "C1", name: "AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C01", ...camp });
      return [a];
    };
    s.insights = [...spend("AD1", 10), ...spend("AD2", 12)];
    s.orders = DAY.map((d) => orderAtMidnight("AD3", d));
    s.accounts = build({ parsedObjective: "WEB", name: "AsrarJamal_KamaaEye_SY_WEB_SALES_CBO_011226_C01" });
    expect((await planNight(NOW)).decisions.map((d) => d.targetId)).toEqual(["AD2", "AD1"]);
    s.accounts = build({ parsedObjective: "MSG" });
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.held).toContainEqual(expect.objectContaining({ targetId: "C1", level: "campaign" }));
  });
  it("D231: a campaign that is not for sales is not judged by orders — by Meta's objective, or by the owner's mark (either way, and he can take it off)", async () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 50 }, adsetPauseDays: 9, ad: { ...DEFAULT_RULES.ad, spendZeroSales: 5 } };
    const build = (camp: Record<string, unknown>) => {
      const a = account([adset([ad("AD1"), ad("AD2"), ad("AD3", { status: "PAUSED" })])]);
      Object.assign((a.campaigns as Record<string, unknown>[])[0]!, { metaId: "C1", name: "SehaPlus_Hiring_SY_WA_051226_C01", ...camp });
      return [a];
    };
    s.insights = [...spend("AD1", 10), ...spend("AD2", 12)];
    s.orders = DAY.map((d) => orderAtMidnight("AD3", d));
    // sales objective: judged
    s.accounts = build({ objective: "OUTCOME_SALES" });
    expect((await planNight(NOW)).decisions.map((d) => d.targetId)).toEqual(["AD2", "AD1"]);
    // another objective: held, nothing proposed — the name is not read
    s.accounts = build({ objective: "OUTCOME_LEADS" });
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([]);
    expect(p.held).toContainEqual(expect.objectContaining({ targetId: "C1", level: "campaign" }));
    // the owner says it is sales: judged again
    s.kinds = { C1: "sales" };
    expect((await planNight(NOW)).decisions.map((d) => d.targetId)).toEqual(["AD2", "AD1"]);
    // the owner says a sales-objective campaign is not sales: held
    s.kinds = { C1: "other" };
    s.accounts = build({ objective: "OUTCOME_SALES" });
    expect((await planNight(NOW)).decisions).toEqual([]);
    // an objective the site never read is not a reason to hide a campaign
    s.kinds = {};
    s.accounts = build({ objective: null });
    expect((await planNight(NOW)).decisions.map((d) => d.targetId)).toEqual(["AD2", "AD1"]);
  });
  it("the product's return stop comes from the shipments of all days", async () => {
    s.accounts = [account([adset([ad("AD1")])])];
    s.counts = [{ productCode: "TIN01", status: "delivered", _count: { _all: 13 } }, { productCode: "TIN01", status: "returned", _count: { _all: 7 } }];
    const p = await planNight(NOW);
    expect(p.decisions).toEqual([expect.objectContaining({ rule: "high_return", targetId: "TIN01" })]);
  });
});

describe("the items a decision becomes", () => {
  it("an ad / an ad set pause carry the status they had; a revert is a budget change; a product pauses its running campaigns", async () => {
    s.objects = { ad: { status: "ACTIVE" }, adset: { status: "ACTIVE", dailyBudget: 36 }, campaigns: [{ metaId: "C1", status: "ACTIVE", dailyBudget: 10 }, { metaId: "C2", status: "CAMPAIGN_PAUSED", dailyBudget: null }] };
    const base = { accountMetaId: "act_1", reasonCode: "S01", sentence: "x" };
    expect(await itemsFor({ ...base, rule: "ad_spend_no_sale", level: "ad", targetId: "AD1", action: "pause" })).toEqual([{ op: "pause", objectType: "ad", objectId: "AD1", before: { status: "ACTIVE" }, after: { status: "PAUSED" } }]);
    expect(await itemsFor({ ...base, rule: "adset_above_breakeven", level: "adset", targetId: "AS1", action: "pause" })).toEqual([{ op: "pause", objectType: "adset", objectId: "AS1", before: { status: "ACTIVE", dailyBudget: 36 }, after: { status: "PAUSED" } }]);
    expect(await itemsFor({ ...base, rule: "adset_revert", level: "adset", targetId: "AS1", action: "reduce", newBudget: 30 })).toEqual([{ op: "set_budget", objectType: "adset", objectId: "AS1", before: { dailyBudget: 36 }, after: { dailyBudget: 30 } }]);
    expect((await itemsFor({ ...base, rule: "high_return", level: "product", targetId: "TIN01", action: "pause" })).map((i) => i.objectId)).toEqual(["C1"]);
  });
  it("an object that is gone gives nothing to propose", async () => {
    s.objects = { ad: null as never, adset: null as never, campaigns: [] };
    const base = { accountMetaId: "act_1", reasonCode: "S01", sentence: "x", rule: "ad_spend_no_sale" as const, action: "pause" as const };
    expect(await itemsFor({ ...base, level: "ad", targetId: "AD1" })).toEqual([]);
    expect(await itemsFor({ ...base, level: "adset", targetId: "AS1" })).toEqual([]);
  });
});

describe("running the round", () => {
  const winnerless = () => {
    s.rules = { ...DEFAULT_RULES, breakeven: { TRF01: 5 } };
    s.accounts = [account([adset([ad("AD1")])])];
    s.insights = spend("AD1", 20);
    s.orders = DAY.map((d) => orderAtMidnight("AD1", d));
    s.objects = { ad: { status: "ACTIVE" }, adset: { status: "ACTIVE", dailyBudget: 30 }, campaigns: [] };
  };
  it("outside the owner's window nothing is read or proposed (no change at noon)", async () => {
    winnerless();
    const r = await runNight(new Date("2026-11-23T09:00:00Z"));
    expect(r).toMatchObject({ acted: false });
    expect(s.proposals).toEqual([]);
    expect(s.scaleCalls).toBe(0);
  });
  it("once a day: a second look after it acted does nothing", async () => {
    winnerless();
    s.done = true;
    expect(await runNight(NOW)).toMatchObject({ acted: false, skipped: "already ran tonight" });
    expect(s.proposals).toEqual([]);
  });
  it("stale data: it waits, tells the owner once, proposes nothing and does not run the ladder", async () => {
    winnerless();
    s.fresh = false;
    expect(await runNight(NOW)).toMatchObject({ acted: false });
    expect(await runNight(NOW)).toMatchObject({ acted: false });
    expect(s.alerts).toHaveLength(1);
    expect(s.alerts[0]).toMatchObject({ kind: "night.waiting" });
    expect(s.proposals).toEqual([]);
    expect(s.scaleCalls).toBe(0);
  });
  it("acting: every decision is a safety change set from the rule, logged, and then the ladder runs", async () => {
    winnerless();
    const r = await runNight(NOW);
    // step 13: this verdict stops the campaign's only ad set — the whole campaign — so the round asks him instead of pausing
    expect(r).toMatchObject({ acted: true, decisions: 1, changes: 0, requests: 1 });
    expect(s.proposals).toEqual([]);
    expect(s.requests[0]).toMatchObject({ kind: "pause_request" });
    expect(s.ruleRuns[0]).toMatchObject({ rule: "adset_above_breakeven", targetId: "AS1", action: "request" });
    expect(s.scaleCalls).toBe(1);
  });
  it("B7e: with the owner's switch off the round does not touch the group rules; on, it runs them after the ladder and adds their answer", async () => {
    winnerless();
    const off = await runNight(NOW);
    expect(s.groupRan).toBe(0);
    expect(off).not.toHaveProperty("groups");
    s.groupRound = true;
    const on = await runNight(NOW);
    expect(s.groupRan).toBe(1);
    expect(on).toMatchObject({ acted: true, groups: { judged: 2, waiting: 1 } });
    expect(s.audits).toContain("groups.propose");
  });
  it("B7e: a failure of the group rules still leaves an acting round, tells the owner and says why", async () => {
    winnerless();
    s.groupRound = true;
    s.groupFails = true;
    const r = await runNight(NOW);
    expect(r).toMatchObject({ acted: true, groups: { failed: true, why: "boom" } });
    expect(s.alerts.some((a) => a.kind === "groups.round_failed")).toBe(true);
  });
  it("a decision inside its 24-hour cooldown is not proposed again", async () => {
    winnerless();
    s.recentRun = true;
    expect(await runNight(NOW)).toMatchObject({ acted: true, changes: 0, skipped: 1 });
    expect(s.proposals).toEqual([]);
  });
});

describe("B7c · the group rules' decisions go through the night round's own door", () => {
  const base = { level: "adset" as const, targetId: "AS1", accountMetaId: "act_1", reasonCode: "S02", name: "BROAD_1" };
  beforeEach(() => {
    s.objects.adset = { metaId: "AS1", status: "ACTIVE", dailyBudget: 125 };
  });
  it("a group_revert is a budget cut to the old figure, and nothing when the budget is not above it", async () => {
    const items = await itemsFor({ ...base, rule: "group_revert", action: "reduce", newBudget: 100, sentence: "x" });
    expect(items).toMatchObject([{ op: "set_budget", objectId: "AS1", before: { dailyBudget: 125 }, after: { dailyBudget: 100 } }]);
    s.objects.adset = { metaId: "AS1", status: "ACTIVE", dailyBudget: 90 };
    expect(await itemsFor({ ...base, rule: "group_revert", action: "reduce", newBudget: 100, sentence: "x" })).toEqual([]);
  });
  it("a group_stop of an ad group is a request to the owner, never a pause by the site, and it is logged under its own name", async () => {
    s.accounts = [account([adset([ad("AD1")])])];
    const d = { ...base, rule: "group_stop" as const, action: "pause" as const, scope: "adset" as const, sentence: "اقتراح توقيف المجموعة" };
    const { actOnDecisions } = await import("@/jobs/night-round");
    const out = await actOnDecisions([d], NOW, {
      modes: async () => ({}),
      accounts: async () => [{ metaId: "act_1", name: "A", dailyCap: null }],
      recent: async () => false,
      propose: (async () => ({ id: "x", state: "executed" })) as never,
      items: itemsFor,
      logRun: async (dd, action) => void s.ruleRuns.push({ rule: dd.rule, action }),
      alarm: async () => undefined,
      alarmAlert: async () => undefined,
      request: async () => ({ created: true }),
      notice: async () => undefined,
      explain: async () => undefined,
    });
    expect(out).toMatchObject({ requests: 1, changes: 0 });
    expect(s.ruleRuns).toContainEqual({ rule: "group_stop", action: "request" });
  });
});
