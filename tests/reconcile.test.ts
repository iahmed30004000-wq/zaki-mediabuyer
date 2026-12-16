/** D348 · «طابق الأرقام»: the three sides of the same days, the way each cost is worked out, and the reasons — written from the numbers, never guessed. */
import { describe, expect, it } from "vitest";
import { accountLine, allWithin, compareLine, foldAccounts, type SpendPart } from "@/core/reconcile";
import { SET_KEYS, type NumbersSet } from "@/core/numbers";

const set = (o: Partial<NumbersSet>): NumbersSet => ({ ...(Object.fromEntries(SET_KEYS.map((k) => [k, null])) as NumbersSet), ...o });
const base = { key: "AAA", name: "حرير", market: "SY", fee: 0.01, factor: 1.16, basis: "mixed" as const };

describe("a line of the comparison", () => {
  it("takes Meta's own spend back out of the site's (no fee), and says the difference is the card's fee", () => {
    const l = compareLine({ ...base, set: set({ spend: 101, pixelPurchases: 40, costPerPixel: 2.53, ordersIn: 35, costPerOrder: 2.89, gapPct: 14.3, confirmedDay: 30, costPerConfirmedDay: 3.37, duplicates: 2 }) });
    expect(l.meta).toEqual({ spend: 100, orders: 40, cost: 2.5 });
    expect(l.site).toMatchObject({ spend: 101, orders: 35, cost: 2.89 });
    expect(l.oms).toEqual({ orders: 35, confirmed: 30, costNew: 2.89, costConfirmed: 3.37 });
    expect(l.realCost).toBe(2.93);
    const w = l.why.join(" | ");
    expect(w).toContain("رسوم البطاقة (1%)");
    expect(w).toContain("البكسل عدّ 14% أكتر");
    expect(w).toContain("زبون مكرر");
    expect(w).toContain("بيوم التأكيد");
  });
  it("a pixel that counted less than the order system says so, and a gap under five percent says nothing", () => {
    expect(compareLine({ ...base, set: set({ spend: 50, pixelPurchases: 18, ordersIn: 30, gapPct: -40, costPerPixel: 2.8, costPerOrder: 1.67 }) }).why.join(" ")).toContain("البكسل عدّ 40% أقل");
    expect(compareLine({ ...base, set: set({ spend: 50, pixelPurchases: 29, ordersIn: 30, gapPct: -3.3 }) }).why.join(" ")).not.toContain("البكسل عدّ");
  });
  it("a missing number is «—» with its reason: never a made-up zero", () => {
    const none = compareLine({ ...base, set: set({}) });
    expect(none.meta).toEqual({ spend: null, orders: null, cost: null });
    expect(none.site.cost).toBeNull();
    expect(none.why.join(" ")).toContain("ما في صرف ميتا");
    const fx = compareLine({ ...base, missingRates: ["SYP"], set: set({ spend: null, ordersIn: 4 }) });
    expect(fx.meta.spend).toBeNull();
    expect(fx.why[0]).toContain("عملة بلا سعر (SYP)");
    // a missing rate is said only on the line whose spend it blanks: a product with a known spend keeps its Meta number
    const known = compareLine({ ...base, missingRates: ["SYP"], set: set({ spend: 40, ordersIn: 10 }) });
    expect(known.meta.spend).toBe(39.6);
    expect(known.why.join(" ")).not.toContain("عملة بلا سعر");
  });
  it("one side missing is said, not hidden behind the other", () => {
    expect(compareLine({ ...base, set: set({ spend: 10, pixelPurchases: 5, costPerPixel: 2.02 }) }).why.join(" ")).toContain("نظام الطلبات ما إلو طلبات");
    expect(compareLine({ ...base, set: set({ spend: 10, ordersIn: 5, costPerOrder: 2.02 }) }).why.join(" ")).toContain("البكسل ما عدّ شي");
  });
  it("the site's cost is the Numbers screen's own, and the number the rule judges by is said apart (the owner's choice per country)", () => {
    const s = set({ spend: 10, pixelPurchases: 5, ordersIn: 5, costPerOrder: 2, costPerPixel: 2 });
    const l = compareLine({ ...base, basis: "meta_ratio", set: s });
    expect(l.site.costBasis).toContain("نفس رقم شاشة الأرقام");
    expect(l.site.cost).toBe(2);
    expect(l.site.judgedBy).toContain("× 1.16");
    expect(compareLine({ ...base, basis: "oms", set: s }).site.judgedBy).toContain("الـOMS");
    expect(compareLine({ ...base, basis: "mixed", set: s }).site.judgedBy).toContain("متل اليوم");
  });
});

describe("an ad account: the site's spend against Meta's own total", () => {
  const a = (meta: number | null, site: number | null, o: object = {}) => accountLine({ metaId: "act_1", name: "كيوان 3", market: "SY", meta, site, ...o });
  it("is fine under five percent, and says the percent either way", () => {
    expect(a(1579, 1560)).toMatchObject({ state: "ok", diffPct: -1.2 });
    expect(a(1000, 1049)).toMatchObject({ state: "ok", diffPct: 4.9 });
    expect(a(1000, 1050)).toMatchObject({ state: "off", diffPct: 5 });
    expect(a(1000, 1000)).toMatchObject({ state: "ok", diffPct: 0 });
  });
  it("an account Meta has spend for and the site holds none of is «missing» — never «ok» and never a small number", () => {
    const m = a(1579, 0);
    expect(m).toMatchObject({ state: "missing", diffPct: -100 });
    expect(m.why).toContain("ما انسحب");
  });
  it("nobody has spend = none; a missing rate says it cannot compare; the table is «كامل» only when nothing is off or missing", () => {
    expect(a(0, 0).state).toBe("none");
    expect(a(null, 5).state).toBe("off");
    expect(a(10, 5, { missingRate: true }).diffPct).toBeNull();
    expect(allWithin([a(1000, 1010), a(0, 0)])).toBe(true);
    expect(allWithin([a(1000, 1010), a(1579, 0)])).toBe(false);
  });
});

describe("folding the pull's rows into accounts", () => {
  const acc = [{ metaId: "act_1", name: "كيوان 3", market: "SY" }, { metaId: "act_2", name: "كيوان 5", market: "JO" }];
  const part = (o: Partial<SpendPart>): SpendPart => ({ acct: "act_1", day: "2026-12-14", level: "ad", residual: false, usd: 0, ...o });
  it("Meta's total is the account-level rows; the site's is the finest level each day has, with the part no ad explained kept in it and shown", () => {
    const lines = foldAccounts(acc, [
      part({ level: "account", usd: 500 }), part({ day: "2026-12-15", level: "account", usd: 520 }),
      part({ usd: 440 }), part({ residual: true, usd: 60 }),
      // 15th: only campaign rows were written (a push): they count, like on the Numbers screen
      part({ day: "2026-12-15", level: "campaign", usd: 520 }),
      // a coarser level on a day that has ad rows is not added on top
      part({ level: "campaign", usd: 500 }),
    ]);
    expect(lines[0]).toMatchObject({ meta: 1020, site: 1020, diffPct: 0, state: "ok", unplaced: 60 });
    expect(lines[0]!.why).toBe("الفرق 0% (أقل من 5%).");
  });
  it("an account with Meta spend and no rows of the site is «missing»; one with a currency that has no rate is not compared; nobody's spend is «none»", () => {
    const lines = foldAccounts(acc, [part({ level: "account", usd: 1579 }), part({ acct: "act_2", level: "ad", usd: null })]);
    expect(lines[0]).toMatchObject({ state: "missing", diffPct: -100 });
    expect(lines[1]).toMatchObject({ meta: null, site: null, diffPct: null });
    expect(foldAccounts([acc[0]!], [])[0]!.state).toBe("none");
  });
  it("says when a big part of a «matching» total sits on no campaign", () => {
    const l = foldAccounts([acc[0]!], [part({ level: "account", usd: 100 }), part({ residual: true, usd: 70 }), part({ usd: 30 })])[0]!;
    expect(l.state).toBe("ok");
    expect(l.why).toContain("منو 70$ (70%) ما انربط بحملة");
  });
});
