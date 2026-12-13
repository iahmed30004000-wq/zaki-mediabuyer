/**
 * The attribution-health job (M09), after the correction: the ratio is of landing-page orders; the messaging orders are one item of their own, with their count, outside the ratio and not called lost; and the alert
 * says what happened to CAPI instead of «—». The thresholds and the report's shape did not move (only optional fields were added).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ orders: [] as Record<string, unknown>[], capi: [] as { state: string; _count: number }[], alerts: [] as { data: { text: string } }[], reports: [] as { create: { text: string } }[] }));
vi.mock("@/server/db", () => ({
  db: {
    insightDaily: { findMany: async () => [] },
    ad: { findMany: async () => [] },
    attributedOrder: { findMany: async () => h.orders },
    capiEvent: { groupBy: async () => h.capi, findMany: async () => [] },
    report: { upsert: async (a: { create: { text: string } }) => void h.reports.push(a) },
    alert: { create: async (a: { data: { text: string } }) => void h.alerts.push(a) },
  },
}));
vi.mock("@/server/capi-switch", () => ({ refreshCapiSend: async () => null }));
vi.mock("@/server/account-activity", () => ({ accountsWithSpend: async () => [] }));

import { buildAttributionHealth, storeAttributionHealth } from "@/jobs/account-safety";

const web = (method: string, lpUrl: string | null = null) => ({ campaignId: null, channel: "website", method, lpUrl, adId: method === "ad_id" ? "120211000000000001" : null });
const msg = (method = "none") => ({ campaignId: null, channel: "whatsapp", method, lpUrl: null, adId: method === "ad_id" ? "120211000000000009" : null });

beforeEach(() => {
  h.orders = [];
  h.capi = [];
  h.alerts.length = 0;
  h.reports.length = 0;
});

describe("messaging orders are out of the ratio, with their count", () => {
  it("1757 messaging orders with no ad referral do not drag the ratio down, are not in the losses, and are counted on their own", async () => {
    h.orders = [...Array.from({ length: 90 }, () => web("ad_id")), ...Array.from({ length: 10 }, () => web("none", "https://p.test/a")), ...Array.from({ length: 1757 }, () => msg())];
    const r = await buildAttributionHealth(new Date("2026-12-13T08:00:00Z"));
    expect(r.attributed_pct).toBe(90);
    expect(r.attribution_health).toBe("good");
    expect(r.messaging).toEqual({ total: 1757, withAdId: 0 });
    expect(r.losses?.map((l) => l.key)).not.toContain("messaging_no_ad");
    expect(r.losses?.reduce((n, l) => n + l.count, 0)).toBe(10);
  });
  it("a week of only messages gives no ratio («—», not a zero or a broken verdict) and the count still shows", async () => {
    h.orders = Array.from({ length: 30 }, () => msg());
    const r = await buildAttributionHealth(new Date("2026-12-13T08:00:00Z"));
    expect(r.attributed_pct).toBeNull();
    expect(r.attribution_health).toBe("good");
    expect(r.messaging?.total).toBe(30);
  });
});

describe("the alert", () => {
  it("names landing-page orders, says why the purchase events have nothing (the OMS is the sender), and gives the messaging count on its own", async () => {
    h.orders = [...Array.from({ length: 20 }, () => web("ad_id")), ...Array.from({ length: 80 }, () => web("none", "https://p.test/a")), ...Array.from({ length: 1757 }, () => msg())];
    await storeAttributionHealth(new Date("2026-12-13T08:00:00Z"));
    const text = h.alerts[0]!.data.text;
    expect(text).toContain("20% بس من طلبات صفحات الهبوط");
    expect(text).toContain("أحداث الشراء لميتا: ما وصل ولا حدث بآخر 7 أيام");
    expect(text).toContain("الـOMS هو اللي بيرسل");
    expect(text).not.toContain("—%");
    expect(text).toContain("رسائل — الإسناد عند نظام الردود (مش مربوط لسا): 1757 طلب");
    const saved = JSON.parse(h.reports[0]!.create.text) as Record<string, unknown>;
    expect(saved).toMatchObject({ attribution_health: "broken", capi_accepted_pct: null, messaging: { total: 1757 } });
  });
  it("with a CAPI percentage it reads «أحداث الشراء لميتا: N% مقبولة» as before", async () => {
    h.orders = Array.from({ length: 100 }, (_, i) => web(i < 20 ? "ad_id" : "none", "https://p.test/a"));
    h.capi = [{ state: "sent", _count: 90 }, { state: "rejected", _count: 10 }];
    await storeAttributionHealth(new Date("2026-12-13T08:00:00Z"));
    expect(h.alerts[0]!.data.text).toContain("أحداث الشراء لميتا: 90% مقبولة");
  });
});
