import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, EMPTY_SNAPSHOT } from "@/core/bank-table";

// invented numbers and invented sheet ids: nothing here is the owner's
const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  stored: null as unknown,
  ads: [] as { metaId: string; name: string; status: string; adSet: { campaign: { name: string } } }[],
  insights: [] as { objectId: string; currency: string | null; source: string | null; _sum: { spend: number; purchases: number } }[],
  sheets: {} as Record<string, Record<string, string>[] | Error>,
  drive: true,
}));

vi.mock("@/server/db", () => ({
  db: {
    ad: { findMany: async () => h.ads },
    insightDaily: { groupBy: async (a: { where: { objectId: { in: string[] } } }) => h.insights.filter((i) => a.where.objectId.in.includes(i.objectId)) },
    setting: {
      upsert: async (a: { update: { value: unknown } }) => {
        h.stored = a.update.value;
        h.settings["bank.snapshot"] = a.update.value;
      },
    },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : k === "bank.table" ? DEFAULT_BANK : EMPTY_SNAPSHOT) }));
vi.mock("@/server/money", () => ({ spendConverter: async () => ({ usd: (r: { spend: unknown; currency?: string | null }) => (r.currency === "XXX" ? { usd: null, missing: "XXX" } : { usd: { toNumber: () => Number(r.spend) } }) }) }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => (h.drive ? { account: {} } : null) }));
vi.mock("@/adapters/sheets", async () => {
  const real = await vi.importActual<typeof import("@/adapters/sheets")>("@/adapters/sheets");
  return {
    ...real,
    readRowsPaged: async (_o: unknown, ref: string) => {
      const r = h.sheets[ref];
      if (r instanceof Error) throw r;
      return { headers: [], rows: r ?? [], truncated: false };
    },
  };
});

import { buildBankSnapshot, loadAdRuns, readBankSnapshot, refreshBankSnapshot } from "@/server/bank-table";

const now = new Date("2026-12-14T06:00:00Z");
const typed = (over: Record<string, unknown> = {}) => ({ ...DEFAULT_BANK, sheets: { SY: "sy-sheet-id-xx!bank", JO: null }, words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"] }, wrongedLimit: 2, successLimit: 10, pixelFactor: 2, ...over });
const ad = (metaId: string, name: string, status = "PAUSED", campaign = "AA") => ({ metaId, name, status, adSet: { campaign: { name: campaign } } });

describe("the bank table's worker run", () => {
  beforeEach(() => {
    h.settings = {};
    h.stored = null;
    h.ads = [];
    h.insights = [];
    h.sheets = {};
    h.drive = true;
  });

  it("one ad is one run: its whole life's spend and purchases, the country from the name, active from Meta's status", async () => {
    h.ads = [ad("1", "AA_V003 test", "ACTIVE"), ad("2", "AA_V004", "PAUSED", "JO · AA"), ad("3", "no number")];
    h.insights = [
      { objectId: "1", currency: "USD", source: "meta", _sum: { spend: 5, purchases: 1 } },
      { objectId: "1", currency: "USD", source: "meta", _sum: { spend: 7, purchases: 2 } },
      { objectId: "2", currency: "USD", source: "meta", _sum: { spend: 1, purchases: 0 } },
    ];
    const { runs } = await loadAdRuns();
    expect(runs).toEqual([
      { country: "SY", product: "AA", number: 3, active: true, spendUsd: 12, purchases: 3 },
      { country: "JO", product: "AA", number: 4, active: false, spendUsd: 1, purchases: 0 },
    ]);
  });

  it("a currency with no rate leaves the spend unknown, never zero", async () => {
    h.ads = [ad("1", "AA_V001")];
    h.insights = [{ objectId: "1", currency: "XXX", source: "meta", _sum: { spend: 9, purchases: 1 } }];
    expect((await loadAdRuns()).runs[0]!.spendUsd).toBeNull();
  });

  it("an ad with no insight rows has no numbers (null), not zero", async () => {
    h.ads = [ad("1", "AA_V001")];
    expect((await loadAdRuns()).runs[0]).toMatchObject({ spendUsd: null, purchases: null });
  });

  it("reads the typed sheet, joins the runs and stores one copy with the hour", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }, { الرقم: "AA_V002", المنتج: "AA", الحالة: "تم" }];
    h.ads = [ad("9", "AA_V002")];
    h.insights = [{ objectId: "9", currency: "USD", source: "meta", _sum: { spend: 20, purchases: 4 } }];
    const s = await buildBankSnapshot(now);
    expect(s).toMatchObject({ builtAt: now.toISOString(), error: null });
    expect(s.table!.rows).toEqual([{ country: "SY", product: "AA", up: 1, running: 0, won: 1, failed: 0, wrongedTwice: 0, unknown: 0 }]);
    expect((await readBankSnapshot()).builtAt).toBe(now.toISOString());
  });

  it("a failed read keeps the last good table and says it is old", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }];
    await buildBankSnapshot(now);
    h.sheets["sy-sheet-id-xx!bank"] = new Error("down");
    const later = new Date(now.getTime() + 3 * 3_600_000);
    const s = await buildBankSnapshot(later);
    expect(s.builtAt).toBe(now.toISOString());
    expect(s.triedAt).toBe(later.toISOString());
    expect(s.error).toBeTruthy();
    expect(s.table!.rows[0]!.up).toBe(1);
  });

  it("a sheet that carries a phone number is not read", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد", ملاحظة: "اتصل 0944123456" }];
    const s = await buildBankSnapshot(now);
    expect(s.error).toMatch(/بيانات زبون/);
    expect(s.table).toBeNull();
  });

  it("no sheet typed: no Google call, an empty table that says the sheet is missing", async () => {
    h.drive = false;
    const s = await buildBankSnapshot(now);
    expect(s.error).toBeNull();
    expect(s.table).toMatchObject({ rows: [], missing: expect.arrayContaining(["sheet"]) });
  });

  it("«حدّث الآن» tries once per ten minutes", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [];
    expect((await refreshBankSnapshot(now)).ok).toBe(true);
    const soon = await refreshBankSnapshot(new Date(now.getTime() + 5 * 60_000));
    expect(soon.ok).toBe(false);
    expect(soon.waitedMin).toBe(5);
    expect((await refreshBankSnapshot(new Date(now.getTime() + 11 * 60_000))).ok).toBe(true);
  });
});
