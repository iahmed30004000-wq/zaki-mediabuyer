/**
 * D198 · THE NUMBERS RIGHT: the truth of a day places spend by the names under a campaign; the one-time rebuild; the cost of an order says «ناقص» when a day of Meta spend is not in; a campaign with no product is
 * named on the line «صرف بلا منتج»; the OMS's canceled orders reach the confirmation rate. The database and the settings are doubles; the arithmetic is the real one.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  hiddenCampaigns: [] as string[],
  hiddenAccounts: [] as string[],
  notCounted: undefined as unknown,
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
    key === "ads.hidden_campaigns" ? s.hiddenCampaigns : key === "ads.hidden_accounts" ? s.hiddenAccounts : key === "numbers.not_counted" ? s.notCounted : key === "currency.rates" ? s.rates : key === "oms.product_conflicts" ? s.conflicts : key === "economics.fx_fee" ? 0 : key === "economics.overhead_factor" ? 1 : key === "truth.confirm_window_h" ? 24 : { targetCost: null, breakeven: {} },
  setSetting: async (key: string, value: unknown) => (s.saved.push({ key, value }), 1),
}));
vi.mock("@/server/redact", () => ({ forViewer: async <T>(v: T) => v }));

import { computeTruthDays, rebuildLastDays } from "@/jobs/truth";
import { NO_PRODUCT, loadNumbers } from "@/lib/numbers-view";
import { missingReason } from "@/core/compare";
import { computeSet, emptyRaw, type Ctx } from "@/core/numbers";

const D = (day: string) => new Date(`${day}T00:00:00Z`);
const DAY = "2026-11-20";
const NOW = new Date("2026-11-22T09:00:00Z");
const econ = (code: string, market = "SY") => ({ productCode: code, name: code, market, price: "20", unitCost: "2", deliveryFee: "1", returnFee: "0", codFeePct: "0", confirmCost: "0.3", stockDays: null, source: "actual" });
const campaign = (metaId: string, code: string, market: string, currency: string) => ({ metaId, productCode: code, parsedMarket: market, account: { market, currency } });
const spend = (objectId: string, amount: number, currency = "USD", day = DAY) => ({ level: "ad", objectId, date: D(day), spend: amount, currency, source: "api", impressions: 1000 });
const order = (id: string, code: string, status: string, over: Row = {}) => ({ omsOrderId: id, productCode: code, market: "SY", currency: "USD", status, orderValue: "20", collected: null, adId: null, createdAtOms: new Date(`${DAY}T10:00:00Z`), matureAt: D("2026-11-21"), isFake: false, method: "ad_id", confirmedAt: null, shippedAt: null, ...over });
const truthOf = (level: string, id: string) => s.truth.find((t) => t.level === level && t.objectId === id)!;
const ctx: Ctx = { fx: 0, deliveryRate: null, econ: null, piecesPerDay: null };

beforeEach(() => {
  Object.assign(s, { rates: {}, conflicts: [], saved: [], econ: [econ("TIN01")], accounts: [], campaigns: [], ads: [], insights: [], orders: [], truth: [], truthDeletes: [], alerts: [], pdays: [], audits: [], aliases: [{ productCode: "TIN01", alias: "طنين" }], hiddenCampaigns: [], hiddenAccounts: [], notCounted: undefined });
});

describe("the spend of a product is all of it", () => {
  it("an ad whose campaign has no product takes it from the ad's or the ad set's name through the aliases: the product total is Meta's total", async () => {
    const linked = { metaId: "C1", name: "TIN01 campaign", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
    const open = { metaId: "C2", name: "حملة 12", productCode: null, parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
    s.campaigns = [linked, open];
    s.ads = [
      { metaId: "AD1", name: "x", adSet: { name: "s1", campaign: linked } },
      { metaId: "AD2", name: "فيديو طنين", adSet: { name: "جمهور", campaign: open } },
      { metaId: "AD3", name: "x", adSet: { name: "y", campaign: { ...open, metaId: "C3", name: "z" } } },
    ];
    s.insights = [spend("AD1", 10), spend("AD2", 25), spend("AD3", 4)];
    await computeTruthDays(D(DAY), D(DAY), NOW);
    // AD1 + AD2 are TIN01's; AD3 has no name that says a product: its spend is on its ad row only, the gap is the named line on the numbers screen
    expect(truthOf("product", "TIN01").spendWithFee).toBe("35");
    expect(truthOf("ad", "AD3").spendWithFee).toBe("4");
    const adTotal = s.truth.filter((t) => t.level === "ad").reduce((n, t) => n + Number(t.spendWithFee), 0);
    const productTotal = s.truth.filter((t) => t.level === "product").reduce((n, t) => n + Number(t.spendWithFee), 0);
    expect(adTotal - productTotal).toBe(4);
  });

  it("an ad with no row at all stays on its own ad row; once the sync wrote it (D198) the same day places it", async () => {
    const linked = { metaId: "C1", name: "TIN01 campaign", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
    s.campaigns = [linked];
    s.ads = [];
    s.insights = [spend("GHOST", 30)];
    await computeTruthDays(D(DAY), D(DAY), NOW);
    expect(s.truth.find((t) => t.level === "product")).toBeUndefined();
    s.truth = [];
    s.ads = [{ metaId: "GHOST", name: "x", adSet: { name: "y", campaign: linked } }];
    await computeTruthDays(D(DAY), D(DAY), NOW);
    expect(truthOf("product", "TIN01").spendWithFee).toBe("30");
  });
});

describe("the one-time rebuild", () => {
  it("works the truth out for every day from 62 days back to today", async () => {
    const linked = { metaId: "C1", name: "n", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
    s.campaigns = [linked];
    s.ads = [{ metaId: "AD1", name: "x", adSet: { name: "s", campaign: linked } }];
    // the days 28/11 – 2/12 had Meta spend that the truth never saw
    s.insights = ["2026-11-28", "2026-11-30", "2026-12-02"].map((d) => spend("AD1", 50, "USD", d));
    const now = new Date("2026-12-05T10:00:00Z");
    const r = await rebuildLastDays(now);
    expect(r.days).toBe("2026-10-04…2026-12-05");
    const product = s.truth.filter((t) => t.level === "product").map((t) => [t.date.toISOString().slice(0, 10), t.spendWithFee]);
    expect(product).toEqual([["2026-11-28", "50"], ["2026-11-30", "50"], ["2026-12-02", "50"]]);
  });
  it("is a fixed slot: D202 made the three one-time tasks ONE ordered task («v2»), and the old ones (v1) are not run again", async () => {
    const worker = await import("node:fs").then((fs) => fs.readFileSync("worker/index.ts", "utf8"));
    expect(worker).toContain('runOnce("history.rebuild", "v2"');
    expect(worker).not.toContain('runOnce("truth.last62"');
    expect(worker).not.toContain('runOnce("meta.backfill"');
  });
});

describe("«صرف بلا منتج» says who is in it", () => {
  it("the campaigns with no product are named, biggest first, and their sum is the line", async () => {
    s.campaigns = [
      { metaId: "C1", name: "حملة طنين", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } },
      { metaId: "C9", name: "حملة 9", productCode: null, parsedMarket: null, account: { market: "SY", currency: "USD" } },
      { metaId: "C8", name: "حملة 8", productCode: null, parsedMarket: null, account: { market: "SY", currency: "USD" } },
    ];
    s.insights = [spend("C1", 10), spend("C9", 600), spend("C8", 40), spend("GHOST-AD", 90)].map((i) => ({ ...i, level: "campaign" }));
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.products.find((p) => p.code === NO_PRODUCT)!.current.spend).toBe(730);
    expect(n.noProduct).toEqual([
      { id: "C9", name: "حملة 9", spend: 600 },
      { name: "إعلان ما انقرا اسمه (GHOST-AD)", spend: 90 },
      { id: "C8", name: "حملة 8", spend: 40 },
    ]);
    // and the sum of the named ones is exactly the line
    expect(n.noProduct!.reduce((x, y) => x + y.spend, 0)).toBe(730);
  });
  it("a campaign the owner said is not his (D359) leaves the line and the totals; so does the spend of an account he took off", async () => {
    s.campaigns = [
      { metaId: "10001", name: "حملة طنين", productCode: "TIN01", parsedMarket: "SY", account: { metaId: "act_100000", market: "SY", currency: "USD" } },
      { metaId: "90009", name: "Cozywear W27 Egypt", productCode: null, parsedMarket: null, account: { metaId: "act_100000", market: "SY", currency: "USD" } },
      { metaId: "70007", name: "حملة حساب غريب", productCode: "TIN01", parsedMarket: "SY", account: { metaId: "act_555555", market: "SY", currency: "USD" } },
    ];
    s.insights = [spend("10001", 10), spend("90009", 600), spend("70007", 50)].map((i) => ({ ...i, level: "campaign" }));
    const all = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(all.totals.current.spend).toBe(660);
    s.hiddenCampaigns = ["90009"];
    s.hiddenAccounts = ["act_555555"];
    const mine = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(mine.totals.current.spend).toBe(10);
    expect(mine.noProduct).toEqual([]);
  });
  it("a cancelled copy of another order is not a new order (D359): out of «طلبات جديدة» and of the confirmation rate; the owner's list can bring it back", async () => {
    s.orders = [order("A", "TIN01", "confirmed", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }), order("B", "TIN01", "canceled", { rejectionReason: "DUPLICATE_ORDER", canceledAt: new Date(`${DAY}T12:00:00Z`) }), order("C", "TIN01", "canceled", { rejectionReason: "NO_ANSWER" })];
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.totals.current.ordersIn).toBe(2);
    expect(n.totals.current.confirmRate).toBe(50);
    s.notCounted = [];
    const every = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(every.totals.current.ordersIn).toBe(3);
  });
  it("nothing unlinked → nothing said", async () => {
    s.campaigns = [{ metaId: "C1", name: "حملة طنين", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } }];
    s.insights = [spend("C1", 10)].map((i) => ({ ...i, level: "campaign" }));
    expect((await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW)).noProduct).toEqual([]);
  });
});

describe("the cost of a real order is spend ÷ the OMS's orders — or «ناقص»", () => {
  const camp = { metaId: "C1", name: "n", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
  const range = { d: "custom", from: "2026-11-19", to: "2026-11-20" };
  it("both days have spend: the cost is whole (with the fee), spend ÷ orders", async () => {
    s.campaigns = [camp];
    s.insights = [spend("C1", 40, "USD", "2026-11-19"), spend("C1", 60, "USD", "2026-11-20")].map((i) => ({ ...i, level: "campaign" }));
    s.orders = [order("1", "TIN01", "new", { createdAtOms: new Date("2026-11-19T10:00:00Z") }), order("2", "TIN01", "new"), order("3", "TIN01", "new"), order("4", "TIN01", "new")];
    const n = await loadNumbers(range, NOW);
    expect(n.spendGapDays).toEqual([]);
    expect(n.totals.current.costPerOrder).toBe(25);
  });
  it("a day with orders and none of Meta's spend: the cost is null (never a small wrong figure), the days are named, the spend we have stays", async () => {
    s.campaigns = [camp];
    s.insights = [{ ...spend("C1", 5, "USD", "2026-11-20"), level: "campaign" }];
    s.orders = [order("1", "TIN01", "new", { createdAtOms: new Date("2026-11-19T10:00:00Z") }), order("2", "TIN01", "new", { createdAtOms: new Date("2026-11-19T11:00:00Z") }), order("3", "TIN01", "new")];
    const n = await loadNumbers(range, NOW);
    expect(n.spendGapDays).toEqual(["2026-11-19"]);
    expect(n.totals.current.spend).toBe(5);
    expect([n.totals.current.costPerOrder, n.totals.current.costPerConfirmed, n.products[0]!.current.costPerOrder]).toEqual([null, null, null]);
  });
  it("a day with no orders and no spend is not a gap (nothing to divide)", async () => {
    s.campaigns = [camp];
    s.insights = [{ ...spend("C1", 5, "USD", "2026-11-20"), level: "campaign" }];
    s.orders = [order("3", "TIN01", "new")];
    expect((await loadNumbers(range, NOW)).spendGapDays).toEqual([]);
  });
  it("with no Meta spend at all the old message stands (not «ناقص»)", async () => {
    s.orders = [order("3", "TIN01", "new")];
    expect((await loadNumbers(range, NOW)).spendGapDays).toEqual([]);
  });
  it("the pure rule: a gap makes the three costs and the expected profit null; the reason says «ناقص» and which days", () => {
    const raw = { ...emptyRaw(), metaSpend: 100, ordersIn: 50, confirmed: 20, delivered: 10, spendGapDays: ["2026-11-19"] };
    const set = computeSet(raw, ctx);
    expect([set.costPerOrder, set.costPerConfirmed, set.costPerDelivered, set.spend]).toEqual([null, null, null, 100]);
    const facts = { now: "2026-11-22T09:00:00Z", metaLinked: true, spendYesterday: true, omsLinked: true, omsLastPullAt: "2026-11-22T08:00:00Z", spendGap: ["2026-11-19", "2026-12-03"] } as never;
    expect(missingReason("realCost", set, facts)).toBe("ناقص: صرف ميتا مش واصل لأيام 19/11، 3/12");
    expect(computeSet({ ...raw, spendGapDays: undefined }, ctx).costPerOrder).toBe(2);
  });
});

describe("the OMS's canceled orders reach the confirmation rate", () => {
  const camp = { metaId: "C1", name: "n", productCode: "TIN01", parsedMarket: "SY", account: { market: "SY", currency: "USD" } };
  it("canceled before it was ever confirmed is rejected (it counts against the rate); canceled after is cancelled (it does not); the rate is confirmed ÷ (confirmed + rejected)", async () => {
    s.campaigns = [camp];
    s.insights = [{ ...spend("C1", 10), level: "campaign" }];
    s.orders = [
      ...[1, 2, 3, 4, 5, 6].map((i) => order(`c${i}`, "TIN01", "confirmed", { confirmedAt: new Date(`${DAY}T11:00:00Z`) })),
      order("r1", "TIN01", "canceled"),
      order("r2", "TIN01", "canceled"),
      order("x1", "TIN01", "canceled", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }),
      order("n1", "TIN01", "new"),
    ];
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.totals.current).toMatchObject({ ordersIn: 10, confirmed: 6, rejected: 2, cancelled: 1, confirmRate: 75 });
  });
  it("no canceled order at all: the rate is 100% of the decided orders — and a day with no OMS orders has no rate", async () => {
    s.campaigns = [camp];
    s.orders = [order("a", "TIN01", "confirmed", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }), order("b", "TIN01", "new")];
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.totals.current).toMatchObject({ rejected: 0, confirmRate: 100 });
    expect((await loadNumbers({ d: "custom", from: "2026-11-10", to: "2026-11-10" }, NOW)).totals.current.confirmRate).toBeNull();
  });
  it("what Claude pushed for the day still wins over the OMS's count", async () => {
    s.campaigns = [camp];
    s.orders = [order("a", "TIN01", "confirmed", { confirmedAt: new Date(`${DAY}T11:00:00Z`) }), order("r", "TIN01", "canceled")];
    s.pdays = [{ productCode: "TIN01", date: D(DAY), ordersIn: 2, confirmed: 1, rejected: 3, cancelled: 4 }];
    const n = await loadNumbers({ d: "custom", from: DAY, to: DAY }, NOW);
    expect(n.totals.current).toMatchObject({ rejected: 3, cancelled: 4 });
  });
});
