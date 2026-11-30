/**
 * AUDIT A13 (D125). Production: 250 delivered orders and «انشحن —», because the shipping figures came only from pasted numbers. The screens now count the
 * OMS orders: shipped on their ship date, out and stuck as they stand now. A delivered order with no ship date is delivered, not shipped, and said so.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
const s = vi.hoisted(() => ({ orders: [] as Row[], pdays: [] as Row[] }));

vi.mock("@/server/db", () => {
  const none = { findMany: async () => [], groupBy: async () => [] };
  const matches = (o: Row, w: Row) => {
    if (w.isFake === false && o.isFake) return false;
    const within = (at: Date | null, r: Row) => !!at && at >= r.gte && at < r.lt;
    return w.OR.some((c: Row) => (c.status ? o.status === c.status : c.createdAtOms ? within(o.createdAtOms, c.createdAtOms) : within(o.shippedAt, c.shippedAt)));
  };
  return {
    db: {
      attributedOrder: {
        findMany: async ({ where }: Row) => s.orders.filter((o) => matches(o, where)),
        groupBy: async () => [...new Set(s.orders.map((o) => o.productCode))].map((productCode) => ({ productCode, market: "SY", _count: { _all: 1 } })),
      },
      productDay: { findMany: async () => s.pdays },
      insightDaily: none,
      productEconomics: none,
      campaign: none,
      adSet: none,
      ad: none,
      stockSnapshot: none,
      productAlias: none,
    },
  };
});
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "economics.fx_fee" ? 0 : k === "currency.rates" ? {} : { targetCost: null, breakeven: {} }) }));
vi.mock("@/server/redact", () => ({ forViewer: async <T>(v: T) => v }));

import { loadNumbers } from "@/lib/numbers-view";

const NOW = new Date("2026-11-30T12:00:00+03:00");
const day = (d: string) => new Date(`${d}T09:00:00+03:00`);
let n = 0;
const order = (status: string, created: string, shipped: string | null, over: Row = {}): Row => ({ omsOrderId: `o${++n}`, productCode: "P1", market: "SY", currency: "USD", status, createdAtOms: day(created), shippedAt: shipped ? day(shipped) : null, isFake: false, method: "ad_id", ...over });
const week = () => loadNumbers({ d: "7d" }, NOW);

beforeEach(() => {
  s.orders = [];
  s.pdays = [];
});

describe("shipping read from the OMS orders", () => {
  it("«انشحن» counts by ship date — an older order shipped this week is in, an order shipped before it is not", async () => {
    s.orders = [order("shipped", "2026-11-26", "2026-11-27"), order("delivered", "2026-11-10", "2026-11-25"), order("returned", "2026-11-26", "2026-11-28"), order("delivered", "2026-11-10", "2026-11-12"), order("confirmed", "2026-11-28", null)];
    const c = (await week()).totals.current;
    expect(c.shippedOrders).toBe(3);
    // the OMS sends no quantity: pieces are unknown, never zero
    expect(c.shippedPieces).toBeNull();
  });

  it("out with the courier and stuck are how the orders stand now, whenever they were shipped", async () => {
    s.orders = [order("shipped", "2026-11-28", "2026-11-29"), order("shipped", "2026-11-01", "2026-11-02"), order("shipped", "2026-11-20", "2026-11-23"), order("shipped", "2026-11-28", null)];
    const c = (await week()).totals.current;
    expect(c.outForDelivery).toBe(4);
    // 28 days and 7 days out are stuck; one day is not; the one with no ship date is not judged
    expect(c.stuck).toBe(2);
  });

  it("a product with parcels still out and nothing new this week keeps its row", async () => {
    s.orders = [order("shipped", "2026-10-01", "2026-10-02")];
    const data = await week();
    expect(data.products.map((p) => [p.code, p.hasData, p.current.stuck])).toEqual([["P1", true, 1]]);
  });

  it("a window that ended before today has no «now»", async () => {
    s.orders = [order("shipped", "2026-11-01", "2026-11-02")];
    const c = (await loadNumbers({ d: "custom", from: "2026-11-01", to: "2026-11-07" }, NOW)).totals.current;
    expect(c.shippedOrders).toBe(1);
    expect(c.outForDelivery).toBeNull();
    expect(c.stuck).toBeNull();
  });

  it("NEGATIVE: delivered with no ship date is delivered, not shipped — and counted for the line on the screen", async () => {
    s.orders = [order("delivered", "2026-11-28", null), order("delivered", "2026-11-28", "2026-11-29")];
    const data = await week();
    expect(data.totals.current.delivered).toBe(2);
    expect(data.totals.current.shippedOrders).toBe(1);
    expect(data.deliveredNoShipDate).toBe(1);
  });

  it("nothing shipped is a dash, and a fake or a pushed order is never counted as a shipment", async () => {
    s.orders = [order("shipped", "2026-11-28", "2026-11-29", { isFake: true }), order("delivered", "2026-11-28", "2026-11-29", { method: "mcp" }), order("confirmed", "2026-11-28", null)];
    const data = await week();
    expect(data.totals.current.shippedOrders).toBeNull();
    expect(data.totals.current.outForDelivery).toBeNull();
    expect(data.deliveredNoShipDate).toBe(0);
  });

  it("numbers somebody pushed for a day still win over the OMS's", async () => {
    s.orders = [order("shipped", "2026-11-28", "2026-11-28"), order("shipped", "2026-11-28", "2026-11-28")];
    s.pdays = [{ productCode: "P1", date: new Date("2026-11-28T00:00:00Z"), shippedOrders: 9, shippedPieces: 12, outForDelivery: 4, stuck: 1, spend: null, impressions: null, linkClicks: null, pixelPurchases: null, rejectReasons: null, offerBreakdown: null }];
    const c = (await week()).totals.current;
    expect(c).toMatchObject({ shippedOrders: 9, shippedPieces: 12, outForDelivery: 4, stuck: 1 });
  });
});
