import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, EMPTY_SNAPSHOT } from "@/core/bank-table";

// invented numbers and invented sheet ids: nothing here is the owner's
const h = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  stored: null as unknown,
  ads: [] as { metaId: string; name: string; status: string; adSet: { campaign: { name: string } }; startTime?: Date | null; createdAt?: Date }[],
  insights: [] as { objectId: string; currency: string | null; source: string | null; _sum: { spend: number; purchases: number } }[],
  sheets: {} as Record<string, Record<string, string>[] | Error>,
  drive: true,
  products: ["AA"] as string[],
  atRead: undefined as unknown,
  reads: 0,
  truncated: false,
  orders: [] as { adId: string; _count: { _all: number } }[],
}));

vi.mock("@/server/db", () => ({
  db: {
    ad: { findMany: async () => h.ads },
    attributedOrder: { groupBy: async () => h.orders, findFirst: async () => (h.orders.length ? { adId: "x" } : null) },
    productEconomics: { findMany: async () => h.products.map((p) => ({ productCode: p })) },
    insightDaily: { groupBy: async (a: { where: { objectId: { in: string[] } } }) => h.insights.filter((i) => a.where.objectId.in.includes(i.objectId)) },
    setting: {
      upsert: async (a: { where: { key: string }; update: { value: unknown } }) => {
        if (a.where.key === "bank.snapshot") h.stored = a.update.value;
        h.settings[a.where.key] = a.update.value;
      },
      findUnique: async () => ({ version: 3 }),
    },
  },
}));
vi.mock("@/server/counted-orders", () => ({ countedFilter: async () => ({}) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : k === "bank.table" ? DEFAULT_BANK : EMPTY_SNAPSHOT) }));
vi.mock("@/server/money", () => ({ spendConverter: async () => ({ usd: (r: { spend: unknown; currency?: string | null }) => (r.currency === "XXX" ? { usd: null, missing: "XXX" } : { usd: { toNumber: () => Number(r.spend) } }) }) }));
vi.mock("@/adapters/drive", () => ({ driveFromEnv: () => (h.drive ? { account: {} } : null) }));
vi.mock("@/adapters/sheets", async () => {
  const real = await vi.importActual<typeof import("@/adapters/sheets")>("@/adapters/sheets");
  return {
    ...real,
    readRowsPaged: async (_o: unknown, ref: string) => {
      h.atRead = h.stored;
      const r = h.sheets[ref];
      if (r instanceof Error) throw r;
      h.reads++;
      return { headers: [], rows: r ?? [], truncated: h.truncated };
    },
  };
});

import { buildBankSnapshot, loadAdRuns, readBankSnapshot, readVideoVerdicts, refreshBankSnapshot } from "@/server/bank-table";

const now = new Date("2026-12-14T06:00:00Z");
const typed = (over: Record<string, unknown> = {}) => ({ ...DEFAULT_BANK, sheets: { SY: "sy-sheet-id-xx!bank", JO: null }, words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"] }, wrongedLimit: 1.5, successLimit: 7.5, pixelFactor: 3, wrongedTimes: 2, ...over });
const ad = (metaId: string, name: string, status = "PAUSED", campaign = "AA", createdAt = new Date("2026-01-01T00:00:00Z")) => ({ metaId, name, status, createdAt, startTime: null, adSet: { campaign: { name: campaign } } });

describe("the bank table's worker run", () => {
  beforeEach(() => {
    h.settings = {};
    h.stored = null;
    h.ads = [];
    h.insights = [];
    h.sheets = {};
    h.drive = true;
    h.products = ["AA"];
    h.reads = 0;
    h.truncated = false;
    h.orders = [];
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
      { country: "SY", product: "AA", number: 3, active: true, ended: false, inferred: true, realOrders: null, adId: expect.any(String), spendUsd: 12, purchases: 3, livedHours: null, at: expect.any(Number) },
      { country: "JO", product: "AA", number: 4, active: false, ended: true, inferred: true, realOrders: null, adId: expect.any(String), spendUsd: 1, purchases: 0, livedHours: null, at: expect.any(Number) },
    ]);
  });

  it("the OMS's real orders per ad: none named anywhere = unknown for every ad (never a zero that looks like a result); once it names ANY ad, an ad with none is 0", async () => {
    h.ads = [ad("1", "AA_V003", "ACTIVE"), ad("2", "AA_V004", "ACTIVE")];
    expect((await loadAdRuns()).runs.map((r) => r.realOrders)).toEqual([null, null]);
    h.orders = [{ adId: "1", _count: { _all: 7 } }];
    expect((await loadAdRuns()).runs.map((r) => r.realOrders)).toEqual([7, 0]);
  });

  it("the hours an ad ran are its first to last day of daily numbers, both counted, × 24 (one ad over several rows takes the widest span); no daily dates = unknown", async () => {
    h.ads = [ad("1", "AA_V003"), ad("2", "AA_V004")];
    const day = (d: string) => new Date(`${d}T00:00:00Z`);
    h.insights = [
      { objectId: "1", currency: "USD", source: "meta", _sum: { spend: 5, purchases: 1 }, _min: { date: day("2026-12-10") }, _max: { date: day("2026-12-11") } },
      { objectId: "1", currency: "USD", source: "meta", _sum: { spend: 7, purchases: 2 }, _min: { date: day("2026-12-09") }, _max: { date: day("2026-12-11") } },
      { objectId: "2", currency: "USD", source: "meta", _sum: { spend: 1, purchases: 0 }, _min: { date: null }, _max: { date: null } },
    ] as never;
    const { runs } = await loadAdRuns();
    expect(runs.map((r) => r.livedHours)).toEqual([72, null]);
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

  it("B9: with the sheets switched off no sheet is read: the try fails with a sentence and keeps the last copy", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }];
    h.settings["sheets.off"] = true;
    const s = await buildBankSnapshot(now);
    expect(s.error).toMatch(/الشيتات مطفية/);
    expect(h.reads).toBe(0);
    h.settings["sheets.off"] = false;
    expect((await buildBankSnapshot(now)).error).toBeNull();
    expect(h.reads).toBeGreaterThan(0);
  });
  it("reads the typed sheet, joins the runs and stores one copy with the hour", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }, { الرقم: "AA_V002", المنتج: "AA", الحالة: "تم" }];
    h.ads = [ad("9", "AA_V002")];
    h.insights = [{ objectId: "9", currency: "USD", source: "meta", _sum: { spend: 15, purchases: 6 } }];
    const s = await buildBankSnapshot(now);
    expect(s).toMatchObject({ builtAt: now.toISOString(), error: null });
    expect(s.table!.rows).toEqual([{ country: "SY", product: "AA", up: 1, running: 0, won: 1, failed: 0, wrongedTwice: 0, unknown: 0 }]);
    expect((await readBankSnapshot()).builtAt).toBe(now.toISOString());
  });

  it("stores a row per (video, country) for the hub's door: each country from its own sheet, a video that never had an ad is «new», and the setting's version is the rule's version", async () => {
    h.settings["bank.table"] = typed({ sheets: { SY: "sy-sheet-id-xx!bank", JO: "jo-sheet-id-xx!bank" } });
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "تم" }];
    h.sheets["jo-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }, { الرقم: "AA_V002", المنتج: "AA", الحالة: "جديد" }];
    h.ads = [ad("9", "AA_V001", "PAUSED", "SY · AA")];
    h.insights = [{ objectId: "9", currency: "USD", source: "meta", _sum: { spend: 15, purchases: 6 } }];
    await buildBankSnapshot(now);
    const v = await readVideoVerdicts();
    expect(v.ruleVersion).toBe(3);
    expect(v.builtAt).toBe(now.toISOString());
    expect(v.rows.map((r) => `${r.country}:${r.number}:${r.verdict}`)).toEqual(["JO:1:new", "JO:2:new", "SY:1:succeeded"]);
  });

  it("a failed try keeps the last stored rows; a sheet the owner takes away takes its rows away", async () => {
    h.settings["bank.table"] = typed({ sheets: { SY: "sy-sheet-id-xx!bank", JO: "jo-sheet-id-xx!bank" } });
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }];
    h.sheets["jo-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }];
    await buildBankSnapshot(now);
    h.sheets["jo-sheet-id-xx!bank"] = new Error("down");
    await buildBankSnapshot(new Date(now.getTime() + 3 * 3_600_000));
    expect((await readVideoVerdicts()).rows).toHaveLength(2);
    h.settings["bank.table"] = typed({ sheets: { SY: "sy-sheet-id-xx!bank", JO: null } });
    await buildBankSnapshot(new Date(now.getTime() + 6 * 3_600_000));
    expect((await readVideoVerdicts()).rows.map((r) => r.country)).toEqual(["SY"]);
    h.settings["bank.table"] = typed({ sheets: { SY: null, JO: null } });
    await buildBankSnapshot(new Date(now.getTime() + 9 * 3_600_000));
    expect((await readVideoVerdicts()).rows).toEqual([]);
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

  it("a product code the site does not know (a name or a number in that cell) is left out and counted", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }, { الرقم: "7", المنتج: "Ahmad", الحالة: "جديد" }];
    const s = await buildBankSnapshot(now);
    expect(s.table!.rows.map((r) => r.product)).toEqual(["AA"]);
    expect(s.table!.skipped).toBe(1);
  });

  it("a sheet bigger than the cap fails the try with a sentence and keeps no table", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }];
    h.truncated = true;
    const s = await buildBankSnapshot(now);
    expect(s.error).toMatch(/أكبر من الحد/);
    expect(s.table).toBeNull();
  });

  it("an account with more ads than the bound fails the try with a sentence", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [];
    h.ads = Array.from({ length: 20_001 }, (_, i) => ad(String(i), "AA_V001"));
    const s = await buildBankSnapshot(now);
    expect(s.error).toMatch(/أكبر من الحد/);
  });

  it("the sheet rows it could not place reach the stored copy (counted, not dropped silently)", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [{ الرقم: "AA_V001", المنتج: "AA", الحالة: "جديد" }, { المنتج: "AA", الحالة: "جديد" }];
    const s = await buildBankSnapshot(now);
    expect(s.table!.skipped).toBe(1);
  });

  it("a try is claimed before the sheets are read (a second tap meets it)", async () => {
    h.settings["bank.table"] = typed();
    h.sheets["sy-sheet-id-xx!bank"] = [];
    await buildBankSnapshot(now);
    expect((h.atRead as { triedAt: string }).triedAt).toBe(now.toISOString());
  });

  it("no sheet typed: no Google call, no query over the ads, an empty table that says the sheet is missing", async () => {
    h.ads = [ad("1", "AA_V001")];
    h.drive = false;
    const s = await buildBankSnapshot(now);
    expect(s.error).toBeNull();
    expect(s.table).toMatchObject({ rows: [], missing: expect.arrayContaining(["sheet"]) });
    expect(h.reads).toBe(0);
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
