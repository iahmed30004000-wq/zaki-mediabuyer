/** «البنك» page data (D338): what the cards get from the rows and from the stored lifetimes. In-memory, every name invented. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], lives: null as unknown, selects: [] as unknown[] }));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: { findMany: async (q: { select?: unknown; where?: { id?: { in: string[] } } }) => (q.where?.id ? s.rows.filter((r) => q.where!.id!.in.includes(r.id as string)) : (s.selects.push(q.select), s.rows)) },
    productEconomics: { findMany: async () => [{ productCode: "AAA", name: "حرير" }] },
    productAlias: { findMany: async () => [] },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.lives }));
vi.mock("@/server/bank-states", () => ({ loadBankView: async () => ({ rows: [], noCountry: 0, cut: false }) }));
import { loadBankPage, scriptsOf } from "@/server/bank-page";

const row = (o: Record<string, unknown>) => ({ id: "r1", vName: "AAA_V10_20261210_MZ", productCode: "AAA", country: "SY", flowStatus: "in_ad", status: "bank", maker: "muse", videoNumber: "V10", dayTag: "2026-12-10", videoUrl: null, driveFileId: "abcdefghijk123", scriptText: "سيناريو", ...o });
beforeEach(() => Object.assign(s, { rows: [row({})], lives: null, selects: [] }));

describe("loadBankPage", () => {
  it("before any refresh nothing is known: «—» (null), never zero", async () => {
    const c = (await loadBankPage()).cards[0]!;
    expect([c.uses, c.orders, c.costPerOrder]).toEqual([null, null, null]);
  });
  it("after a refresh a video that never ran an ad is a counted 0 uses, its orders and cost still «—»", async () => {
    s.lives = { builtAt: "2026-12-16T09:00:00.000Z", lives: {} };
    const c = (await loadBankPage()).cards[0]!;
    expect([c.uses, c.orders, c.costPerOrder]).toEqual([0, null, null]);
  });
  it("a counted video has its uses, orders and cost per order", async () => {
    s.lives = { builtAt: "2026-12-16T09:00:00.000Z", lives: { "AAA|10|SY": { uses: 3, orders: 200, spendUsd: 360 } } };
    const c = (await loadBankPage()).cards[0]!;
    expect([c.uses, c.orders, c.costPerOrder]).toEqual([3, 200, 1.8]);
    expect(c.status).toBe("in_ad");
    expect(c.statusWord).toBe("شغّال");
    expect(c.previewUrl).toBe("https://drive.google.com/file/d/abcdefghijk123/preview");
  });
  it("never reads a script with the whole bank: the list select has none; the cards on screen read theirs by id", async () => {
    await loadBankPage();
    expect(JSON.stringify(s.selects[0])).not.toContain("scriptText");
    expect((await loadBankPage()).cards[0]!.script).toBeNull();
    expect(await scriptsOf(["r1"])).toEqual({ r1: "سيناريو" });
    expect(await scriptsOf([])).toEqual({});
  });
  it("a Drive id that is not a Drive id never becomes a link; an old row keeps its own word", async () => {
    s.rows = [row({ driveFileId: "x\" onload=\"y", flowStatus: null, status: "winner", videoNumber: null, country: null })];
    const c = (await loadBankPage()).cards[0]!;
    expect(c.previewUrl).toBeNull();
    expect(c.openUrl).toBeNull();
    expect([c.status, c.statusWord, c.tone]).toEqual([null, "رابح", "plain"]);
  });
});
