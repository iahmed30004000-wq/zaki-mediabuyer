/**
 * T8 — an ad's own numbers in the landing address are not a phone. A Meta ad id has zeros inside it, which the phone check used to read as an international prefix: the landing address of such an order was dropped
 * (and the page it came from, and why it was lost, vanished with it). The phone check itself is not weaker: a phone anywhere in the address, or in an id parameter that starts with 0 or +, still drops it.
 */
import { describe, expect, it } from "vitest";
import { OmsOrder, safeAttributedOrder, toAttributedOrder } from "@/adapters/oms";

const order = (landing: string) => OmsOrder.parse({ order_id: "o1", product_code: "TRF01", country: "SY", channel: "website", ad_id: "120211000000000001", landing_page: landing, status: "new", created_at: "2026-12-01T10:00:00Z", order_value: "20.00", currency: "USD" });
const TAGS = "utm_source=fb&utm_medium=fb&utm_campaign=120210000000000009&utm_term=120210000000000005&utm_content=120211000000000001&ad_name=CR00147_H07_HER_LP1";

describe("the ad's numbers in the address", () => {
  it("a normal Meta link keeps its landing address (and the strict form accepts it)", () => {
    const o = order(`https://pages.zakiai.io/p/trf01?${TAGS}`);
    expect(safeAttributedOrder(o, 24).scrubbed).toEqual([]);
    expect(safeAttributedOrder(o, 24).row.lpUrl).toBe(`https://pages.zakiai.io/p/trf01?${TAGS}`);
    expect(() => toAttributedOrder(o, 24)).not.toThrow();
  });
  it("the id at the end of the address, or before a #, is the same", () => {
    expect(safeAttributedOrder(order("https://pages.zakiai.io/p/a?utm_content=120211000000000001"), 24).scrubbed).toEqual([]);
    expect(safeAttributedOrder(order("https://pages.zakiai.io/p/a?utm_content=120211000000000001#top"), 24).scrubbed).toEqual([]);
  });
  it("a phone is still caught: in a path, in another parameter, or as an id that starts with 0 or +", () => {
    for (const bad of [
      "https://pages.zakiai.io/p/a?x=0944123456",
      "https://pages.zakiai.io/p/00963944123456",
      "https://pages.zakiai.io/p/a?utm_content=00963944123456",
      "https://pages.zakiai.io/p/a?utm_content=%2B963944123456&ph=+963944123456",
      "https://pages.zakiai.io/p/a?utm_content=120211000000000001&ph=00963944123456",
      "https://pages.zakiai.io/p/a?utm_source=00963944123456",
    ]) {
      expect(safeAttributedOrder(order(bad), 24).scrubbed, bad).toEqual(["landing_page"]);
    }
  });
});
