/**
 * D197 · ONE READ PER REQUEST. The numbers' tables were read 7 times for one page (every loader asked for its own copy). With React's per-request memo (here: a real one standing in for it) the
 * second, third… loader of the same request asks the database nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  db: {
    productDay: { findMany: vi.fn() },
    insightDaily: { groupBy: vi.fn() },
    attributedOrder: { findMany: vi.fn(), groupBy: vi.fn(async () => []) },
    productEconomics: { findMany: vi.fn() },
    campaign: { findMany: vi.fn() },
    adSet: { findMany: vi.fn() },
    ad: { findMany: vi.fn() },
    stockSnapshot: { findMany: vi.fn() },
    productAlias: { findMany: vi.fn() },
  },
  memos: [] as Map<string, unknown>[],
}));
vi.mock("@/server/db", () => ({ db: h.db }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "economics.fx_fee" ? "0.01" : { targetCost: 3, breakeven: {} }) }));
vi.mock("@/server/redact", () => ({ forViewer: async <T>(v: T) => v }));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <A extends unknown[], R>(f: (...a: A) => R) => {
    const memo = new Map<string, R>();
    h.memos.push(memo);
    return (...a: A): R => {
      const k = JSON.stringify(a);
      if (!memo.has(k)) memo.set(k, f(...a));
      return memo.get(k)!;
    };
  },
}));

import { loadSeries, loadSeriesMany } from "@/lib/numbers-view";

const NOW = new Date("2026-11-22T09:00:00.000Z");

describe("the numbers' tables, once for the whole request", () => {
  beforeEach(() => {
    delete process.env.MOCK_MODE;
    for (const t of Object.values(h.db)) for (const fn of Object.values(t)) (fn as ReturnType<typeof vi.fn>).mockReset().mockResolvedValue([]);
    h.db.attributedOrder.groupBy.mockResolvedValue([]);
    for (const m of h.memos) m.clear(); // a new request
  });

  it("a second loader with another stretch and another product reads no table again", async () => {
    await loadSeriesMany(["realCost", "orders", "spend"], { now: NOW });
    const first = Object.fromEntries(Object.entries(h.db).map(([t, fns]) => [t, Object.values(fns).reduce((n, fn) => n + (fn as ReturnType<typeof vi.fn>).mock.calls.length, 0)]));
    expect(first.productDay).toBe(1);
    await loadSeriesMany(["orders"], { days: 7, now: NOW });
    await loadSeries("spend", 30, "TIN01", NOW);
    await loadSeriesMany(["confirmRate"], { product: "TRF01", now: NOW });
    const after = Object.fromEntries(Object.entries(h.db).map(([t, fns]) => [t, Object.values(fns).reduce((n, fn) => n + (fn as ReturnType<typeof vi.fn>).mock.calls.length, 0)]));
    expect(after).toEqual(first);
  });
});
