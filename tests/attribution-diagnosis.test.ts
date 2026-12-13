/**
 * T4 · D142 — «صحة الإسناد»: the one number is split by channel and every order without an ad id is put where it was lost (ad link · Pages · OMS · replies); pushed tallies are not counted; and a
 * phone-like free field no longer fails the whole pull of the OMS.
 */
import { describe, expect, it } from "vitest";
import { attributionHealth } from "@/core/account-safety";
import { diagnoseAttribution, lossOf, type OrderFacts } from "@/core/attribution-diagnosis";
import { OmsOrder, safeAttributedOrder, toAttributedOrder } from "@/adapters/oms";

const web = (lpUrl: string | null, adId: string | null = null): OrderFacts => ({ channel: "website", method: adId ? "ad_id" : "none", adId, lpUrl });
const msg = (adId: string | null = null): OrderFacts => ({ channel: "whatsapp", method: adId ? "ad_id" : "none", adId, lpUrl: null });

describe("where one order was lost", () => {
  it.each([
    ["https://pages.zakiai.io/p/trf01?utm_source=fb&utm_medium=Facebook_Mobile_Feed&utm_campaign=1202&utm_term=1203&utm_content=120211000000000001&ad_name=CR00147", "oms_not_mapped"],
    ["https://pages.zakiai.io/p/trf01?utm_source=fb&utm_content={{ad.id}}", "macro_not_filled"],
    ["https://pages.zakiai.io/p/trf01?utm_source=fb&utm_content=%7B%7Bad.id%7D%7D", "macro_not_filled"],
    ["https://pages.zakiai.io/p/trf01?utm_source=fb&utm_campaign=1202", "link_without_ad_id"],
    ["https://pages.zakiai.io/p/trf01?fbclid=IwAR1", "link_without_ad_id"],
    ["https://pages.zakiai.io/p/trf01", "no_params"],
    ["https://pages.zakiai.io/p/trf01?ref=home", "no_params"],
    ["/p/trf01?ad_id=120211000000000001", "oms_not_mapped"],
    ["", "no_landing"],
  ])("%s → %s", (lp, want) => expect(lossOf({ channel: "website", lpUrl: lp || null })).toBe(want));
  it("a messaging order has its own place: the replies", () => expect(lossOf({ channel: "whatsapp", lpUrl: null })).toBe("messaging_no_ad"));
});

describe("the week, as the owner's 49.1% looked", () => {
  // 100 real orders: 28 of 60 landing-page orders came with an ad id, 21 of 40 messages did
  const orders: OrderFacts[] = [
    ...Array.from({ length: 28 }, () => web("https://pages.zakiai.io/p/a?utm_content=120211000000000001", "120211000000000001")),
    ...Array.from({ length: 20 }, () => web("https://pages.zakiai.io/p/a?utm_content=120211000000000001")),
    ...Array.from({ length: 8 }, () => web("https://pages.zakiai.io/p/a")),
    ...Array.from({ length: 4 }, () => web(null)),
    ...Array.from({ length: 21 }, () => msg("120211000000000009")),
    ...Array.from({ length: 19 }, () => msg()),
  ];
  const d = diagnoseAttribution([...orders, { channel: "website", method: "mcp", adId: null, lpUrl: null }]);
  it("the ratio is of landing-page orders only; the messaging orders are one item of their own (not lost, not «organic»), and the week still shows both channels", () => {
    expect(d).toMatchObject({ total: 60, withAdId: 28, pct: 46.7, messaging: { total: 40, withAdId: 21 } });
    expect(d.byChannel).toEqual([
      { channel: "website", total: 60, withAdId: 28, pct: 46.7 },
      { channel: "whatsapp", total: 40, withAdId: 21, pct: 52.5 },
    ]);
  });
  it("puts the 32 lost landing-page orders where they were lost, biggest first, each with what has to change — the messages are not among them", () => {
    expect(d.losses.map((l) => [l.key, l.count, l.place])).toEqual([
      ["oms_not_mapped", 20, "oms"],
      ["no_params", 8, "pages"],
      ["no_landing", 4, "oms"],
    ]);
    expect(d.losses[0]!.fix).toContain("utm_content");
    expect(d.losses.reduce((n, l) => n + l.count, 0)).toBe(32);
  });
  it("never carries an address or an id — counts and words only", () => {
    expect(JSON.stringify(d)).not.toMatch(/pages\.zakiai|1202110000/);
  });
});

describe("the health judgement", () => {
  const base = { campaigns: [], capiAcceptedPct: null, capiErrors: [] };
  it("a pushed tally is not in the denominator", () => {
    const h = attributionHealth({ ...base, ordersByMethod: { ad_id: 5, none: 5, mcp: 40 } });
    expect(h.attributed_pct).toBe(50);
  });
  it("carries the diagnosis into the report (additive: older reports have none)", () => {
    const d = diagnoseAttribution([web(null), web(null, "120211000000000001")]);
    const h = attributionHealth({ ...base, ordersByMethod: { ad_id: 1, none: 1 }, diagnosis: d });
    expect(h.by_channel).toHaveLength(1);
    expect(h.losses?.[0]?.key).toBe("no_landing");
    expect(attributionHealth({ ...base, ordersByMethod: { ad_id: 1 } }).losses).toBeUndefined();
  });
});

describe("a phone-like free field no longer fails the whole pull", () => {
  const raw = OmsOrder.parse({ order_id: "o1", product_code: "TRF01", country: "SY", channel: "website", ad_id: "120211000000000001", ad_name: "اتصل 0944123456", landing_page: "https://pages.zakiai.io/p/a?x=0944123456", status: "new", created_at: "2026-12-02T06:00:00+03:00", order_value: "20.00", currency: "USD" });
  it("the strict form still refuses; the safe form keeps the order and drops (never stores) the two fields", () => {
    expect(() => toAttributedOrder(raw, 24)).toThrow(/refused/);
    const { row, scrubbed } = safeAttributedOrder(raw, 24);
    expect(scrubbed).toEqual(["ad_name", "landing_page"]);
    expect(row).toMatchObject({ omsOrderId: "o1", adId: "120211000000000001", adName: null, lpUrl: null, method: "ad_id" });
    expect(JSON.stringify(row)).not.toContain("0944123456");
  });
  it("an order with clean fields is not touched", () => {
    const clean = OmsOrder.parse({ ...raw, ad_name: "CR00147_H07_HER_LP1", landing_page: "https://pages.zakiai.io/p/a" });
    expect(safeAttributedOrder(clean, 24).scrubbed).toEqual([]);
    expect(safeAttributedOrder(clean, 24).row.adName).toBe("CR00147_H07_HER_LP1");
  });
});
