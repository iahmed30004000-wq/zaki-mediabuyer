/** T8 · D164 — every spelling of «an order from a landing page» is stored as «website» (the word the reports, alerts and the why-lost diagnosis count); messaging channels are only lower-cased. */
import { describe, expect, it } from "vitest";
import { OmsOrder, channelOf, toAttributedOrder } from "@/adapters/oms";
import { diagnoseAttribution } from "@/core/attribution-diagnosis";

const order = (channel: string) => OmsOrder.parse({ order_id: "o1", product_code: "TRF01", country: "SY", channel, ad_id: null, landing_page: "https://pages.zakiai.io/p/a", status: "new", created_at: "2026-12-01T10:00:00Z", order_value: "20.00", currency: "USD" });

describe("the channel word", () => {
  it("the OMS's own word for a landing-page order is stored as «website»", () => {
    for (const c of ["landing_page", "Landing Page", "landing-page", "WEBSITE", "web", "pages", " zaki_pages "]) expect(channelOf(c), c).toBe("website");
    expect(toAttributedOrder(order("landing_page"), 24).channel).toBe("website");
  });
  it("messaging channels stay messaging (lower case); an unknown word is kept, not guessed", () => {
    expect(channelOf("WhatsApp")).toBe("whatsapp");
    expect(channelOf("messenger")).toBe("messenger");
    expect(channelOf("Instagram")).toBe("instagram");
    expect(channelOf("something_new")).toBe("something_new");
  });
  it("so a landing-page order without an ad is told apart from a message order in the diagnosis", () => {
    const web = toAttributedOrder(order("landing_page"), 24);
    const d = diagnoseAttribution([{ channel: web.channel, method: web.method, adId: web.adId, lpUrl: web.lpUrl }]);
    expect(d.losses[0]?.key).toBe("no_params");
  });
});
