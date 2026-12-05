/**
 * D217 · NEW AND CONFIRMED ON THE HOME: «طلبات جديدة باليوم» (the old «حقيقية», same count) beside «طلبات مؤكدة باليوم» (the OMS's confirmations by the DAY OF THE CONFIRMATION), and «تكلفة الطلب الجديد» beside «تكلفة الطلب المؤكد»
 * (spend with the card fee ÷ the confirmed). Six tiles, per country choice, kept in the worker's summary. The database is a double; the arithmetic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({
  rates: {} as Record<string, unknown>,
  conflicts: [] as unknown[],
  saved: [] as { key: string; value: unknown }[],
  econ: [] as Row[],
  accounts: [] as Row[],
  campaigns: [] as Row[],
  ads: [] as Row[],
  insights: [] as Row[],
  orders: [] as Row[],
  truth: [] as Row[],
  truthDeletes: [] as Row[],
  alerts: [] as Row[],
  pdays: [] as Row[],
  audits: [] as Row[],
  aliases: [] as Row[],
}));

const flatten = () => s.insights.map((i) => ({ ...i, _sum: { spend: i.spend, impressions: i.impressions ?? 0, linkClicks: 0, purchases: 0 } }));
const distinct = (rows: Row[], by: string[]) => [...new Map(rows.map((r) => [by.map((k) => r[k]).join("|"), Object.fromEntries(by.map((k) => [k, r[k]]))])).values()].map((r) => ({ ...r, _count: { _all: 1 } }));

vi.mock("@/server/db", () => ({
  db: {
    productEconomics: {
      findMany: async () => s.econ,
      findUnique: async ({ where }: { where: Row }) => s.econ.find((e) => e.productCode === where.productCode) ?? null,
      upsert: async ({ where, create, update }: Row) => {
        const e = s.econ.find((x) => x.productCode === where.productCode);
        if (e) Object.assign(e, update);
        else s.econ.push({ ...create });
      },
      updateMany: async ({ where, data }: Row) => s.econ.filter((e) => e.productCode === where.productCode).forEach((e) => Object.assign(e, data)),
    },
    productAlias: { findMany: async () => s.aliases, upsert: async () => ({}) },
    adAccount: { findMany: async () => s.accounts },
    campaign: { findMany: async () => s.campaigns },
    adSet: { findMany: async () => [] },
    ad: { findMany: async () => s.ads },
    insightDaily: {
      findMany: async ({ where }: Row) => s.insights.filter((i) => !(where.date instanceof Date) || i.date.getTime() === where.date.getTime()),
      groupBy: async () => flatten(),
    },
    attributedOrder: {
      findMany: async ({ where }: Row) => s.orders.filter((o) => !where?.createdAtOms || (o.createdAtOms >= where.createdAtOms.gte && o.createdAtOms < where.createdAtOms.lt)),
      deleteMany: async () => ({ count: 0 }),
      upsert: async ({ create }: Row) => void s.orders.push(create),
      groupBy: async ({ by }: { by: string[] }) => distinct(s.orders, by),
    },
    truthDaily: { upsert: async ({ create }: Row) => void s.truth.push(create), deleteMany: async (q: Row) => void s.truthDeletes.push(q), findMany: async () => s.truth.filter((t) => t.spendMissing || t.moneyMissing) },
    alert: { create: async ({ data }: Row) => void s.alerts.push(data) },
    auditLog: { findFirst: async ({ where }: Row) => s.audits.find((a) => a.targetId === where.targetId) ?? null },
    productDay: { findMany: async () => s.pdays },
    stockSnapshot: { findMany: async () => [] },
  },
}));
vi.mock("@/server/settings", () => ({
  getSetting: async (key: string) =>
    key === "currency.rates" ? s.rates : key === "oms.product_conflicts" ? s.conflicts : key === "economics.fx_fee" ? 0 : key === "economics.overhead_factor" ? 1 : key === "truth.confirm_window_h" ? 24 : { targetCost: null, breakeven: {} },
  setSetting: async (key: string, value: unknown) => (s.saved.push({ key, value }), 1),
}));
vi.mock("@/server/redact", () => ({ forViewer: async <T>(v: T) => v }));

import { loadNumbers } from "@/lib/numbers-view";
import { HOME_METRICS, METRICS, homeTiles, missingReason, valueOf, wasNow } from "@/core/compare";
import { computeSet, emptyRaw, SET_KEYS, STATS, type Ctx, type NumbersSet } from "@/core/numbers";
import { GLOSSARY } from "@/lib/glossary";
import { homeKey, homeOf } from "@/server/dash-snapshot";
import type { SourceFacts } from "@/core/numbers-readiness";

const D = (day: string) => new Date(`${day}T00:00:00Z`);
const DAY = "2026-11-20";
const NOW = new Date("2026-11-22T09:00:00Z");
const econ = (code: string, market = "SY") => ({ productCode: code, name: code, market, price: "20", unitCost: "2", deliveryFee: "1", returnFee: "0", codFeePct: "0", confirmCost: "0.3", stockDays: null, source: "actual" });
const order = (id: string, code: string, status: string, over: Row = {}) => ({ omsOrderId: id, productCode: code, market: "SY", currency: "USD", status, orderValue: "20", collected: null, adId: null, createdAtOms: new Date(`${DAY}T10:00:00Z`), matureAt: D("2026-11-21"), isFake: false, method: "ad_id", confirmedAt: null, shippedAt: null, ...over });
const ctx: Ctx = { fx: 0, deliveryRate: null, econ: null, piecesPerDay: null };
const FACTS: SourceFacts = { now: NOW.toISOString(), metaLinked: true, spendYesterday: true, omsLinked: true, omsLastPullAt: "2026-11-22T08:30:00.000Z", productsWithoutBreakeven: 0, unmappedFolders: 0, productsWithoutName: 0, stockFresh: true };
const WINDOW = { days: 7, toDay: "2026-11-21" };
const set = (over: Partial<NumbersSet> = {}): NumbersSet => ({ ...Object.fromEntries(SET_KEYS.map((k) => [k, null])), ...over }) as NumbersSet;

beforeEach(() => {
  Object.assign(s, { rates: {}, conflicts: [], saved: [], econ: [econ("TIN01")], accounts: [], campaigns: [], ads: [], insights: [], orders: [], truth: [], truthDeletes: [], alerts: [], pdays: [], audits: [], aliases: [{ productCode: "TIN01", alias: "طنين" }] });
});

describe("the confirmed orders of a day: by the day of the confirmation", () => {
  const camp = { metaId: "C1", name: "n", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
  const orders = () => [
    // came in two days before, confirmed ON the day → counts on the day (not in the new orders of the day)
    order("A", "TIN01", "confirmed", { createdAtOms: new Date("2026-11-18T10:00:00Z"), confirmedAt: new Date(`${DAY}T09:00:00Z`) }),
    // no confirmation time → the day it came in
    order("B", "TIN01", "confirmed"),
    // confirmed the next day → not on this day
    order("C", "TIN01", "delivered", { confirmedAt: new Date("2026-11-21T09:00:00Z") }),
    // a pushed order: its time is made up → the day it came in
    order("D", "TIN01", "confirmed", { method: "mcp", confirmedAt: new Date("2026-11-25T09:00:00Z") }),
    // canceled and still new: never confirmed
    order("E", "TIN01", "canceled", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }),
    order("F", "TIN01", "new"),
  ];

  it("counts the confirmations of the day (A, B, D) — whenever the order came in; the new ones of the day are the ones that came in (B–F)", async () => {
    s.campaigns = [camp];
    s.insights = [{ level: "campaign", objectId: "C1", date: D(DAY), spend: 60, currency: "USD", source: "api", impressions: 1000 }];
    s.orders = orders();
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    const cur = n.products.find((p) => p.code === "TIN01")!.current;
    expect(cur.ordersIn).toBe(5);
    expect(cur.confirmedDay).toBe(3);
    expect(cur.costPerOrder).not.toBeNull();
    // spend with the fee ÷ the confirmed: the same numerator as the new-order cost, the other denominator
    expect(cur.costPerConfirmedDay!).toBeCloseTo((cur.costPerOrder! * 5) / 3, 1);
  });

  it("a day with no confirmation is zero from the OMS (and the cost has nothing to divide by: «—»), not a guess", async () => {
    s.campaigns = [camp];
    s.insights = [{ level: "campaign", objectId: "C1", date: D(DAY), spend: 60, currency: "USD", source: "api", impressions: 1000 }];
    s.orders = [order("F", "TIN01", "new")];
    const cur = (await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW)).products.find((p) => p.code === "TIN01")!.current;
    expect(cur.confirmedDay).toBe(0);
    expect(cur.costPerConfirmedDay).toBeNull();
  });
});

describe("the two numbers, by the pure rule", () => {
  it("the cost of a confirmed order = the spend with the fee ÷ the confirmed of the period; a gap in the spend makes it null with the others", () => {
    const raw = { ...emptyRaw(), metaSpend: 100, ordersIn: 50, confirmed: 20, confirmedDay: 25 };
    const cur = computeSet(raw, ctx);
    expect(cur.confirmedDay).toBe(25);
    expect(cur.costPerConfirmedDay).toBe(4);
    expect(cur.costPerOrder).toBe(2);
    expect(computeSet({ ...raw, spendGapDays: ["2026-11-19"] }, ctx).costPerConfirmedDay).toBeNull();
    expect(computeSet({ ...raw, confirmedDay: 0 }, ctx).costPerConfirmedDay).toBeNull();
    expect(computeSet({ ...raw, confirmedDay: null }, ctx).costPerConfirmedDay).toBeNull();
  });

  it("the old «cost of a confirmed» (from the orders that came in) stays, under a name that says so", () => {
    expect(STATS.find((x) => x.key === "costPerConfirmed")!.label).toContain("من طلبات الفترة");
    expect(STATS.find((x) => x.key === "ordersIn")!.label).toBe("الطلبات الجديدة");
    expect(STATS.find((x) => x.key === "costPerOrder")!.label).toBe("تكلفة الطلب الجديد");
  });
});

describe("the six tiles", () => {
  it("the names: new and confirmed, nothing is called «حقيقي» any more, and each has its formula under «قاعدة الاحتساب»", () => {
    expect(HOME_METRICS.map((k) => METRICS[k].label)).toEqual(["طلبات جديدة باليوم", "طلبات مؤكدة باليوم", "تكلفة الطلب الجديد", "تكلفة الطلب المؤكد", "نسبة التأكيد", "الصرف باليوم"]);
    for (const k of HOME_METRICS) {
      const term = GLOSSARY[METRICS[k].term as keyof typeof GLOSSARY];
      expect(term, k).toBeTruthy();
      expect(term.formula.length, k).toBeGreaterThan(10);
      expect(JSON.stringify(term), k).not.toContain("حقيقي");
    }
  });

  it("the confirmed per day is the window's total over its days; the cost of a confirmed one is read as it is", () => {
    expect(valueOf("confirmedOrders", set({ confirmedDay: 70 }), 7)).toBe(10);
    expect(valueOf("costConfirmedOrder", set({ costPerConfirmedDay: 6.5 }), 7)).toBe(6.5);
    expect(valueOf("confirmedOrders", set({ confirmedDay: null }), 7)).toBeNull();
  });

  it("«صرنا» against «كنا» for both: a count up and a cost down are good", () => {
    const a = wasNow("confirmedOrders", set({ confirmedDay: 70 }), set({ confirmedDay: 56 }), [], FACTS, WINDOW);
    expect(a).toMatchObject({ label: "طلبات مؤكدة باليوم", now: 10, was: 8, words: "أكتر 25%", tone: "good", source: "real" });
    const b = wasNow("costConfirmedOrder", set({ costPerConfirmedDay: 5 }), set({ costPerConfirmedDay: 6 }), [], FACTS, WINDOW);
    expect(b).toMatchObject({ label: "تكلفة الطلب المؤكد", now: 5, was: 6, tone: "good" });
  });

  it("a missing one says why: the OMS is not linked, or the spend is not whole", () => {
    expect(missingReason("confirmedOrders", set(), { ...FACTS, omsLinked: false })).toBe("نظام الطلبات مش مربوط");
    expect(missingReason("costConfirmedOrder", set({ confirmedDay: 5 }), { ...FACTS, metaLinked: false })).toBe("ميتا مش مربوطة");
    expect(missingReason("costConfirmedOrder", set({ confirmedDay: 5, spend: 9, costPerConfirmedDay: 2 }), FACTS)).toBeNull();
  });

  it("the six come out in order, each with its source", () => {
    const same = set({ ordersIn: 70, confirmedDay: 35, costPerOrder: 3, costPerConfirmedDay: 6, confirmRate: 50, spend: 700 });
    expect(homeTiles(same, same, FACTS, WINDOW).map((t) => [t.key, t.source])).toEqual([["orders", "real"], ["confirmedOrders", "real"], ["realCost", "real"], ["costConfirmedOrder", "real"], ["confirmRate", "real"], ["spend", "meta"]]);
  });
});

describe("the summary keeps the six per country choice", () => {
  it("«عام» is «all»; a country is its code; the home keeps only what it draws", () => {
    expect(homeKey(null)).toBe("all");
    expect(homeKey("")).toBe("all");
    expect(homeKey("SY")).toBe("SY");
    const c = { tiles: [], allMissing: true, readiness: [], range: {}, prev: {}, funnel: [] } as never;
    expect(Object.keys(homeOf(c)).sort()).toEqual(["allMissing", "readiness", "tiles"]);
  });

  it("the worker writes one entry per choice of the country switcher, and the home reads the one of the chosen country", () => {
    const refresh = readFileSync("src/server/dash-refresh.ts", "utf8");
    expect(refresh).toContain("choicesOfSwitcher");
    expect(refresh).toMatch(/home[,:]/);
    const section = readFileSync("src/components/home/home-sections.tsx", "utf8");
    expect(section).toContain("selectedMarket");
    expect(section).toContain("loadHomeCompare(market)");
    expect(section).not.toContain("حقيقية باليوم");
  });
});
