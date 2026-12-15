/**
 * «حد المظلوم» in HOURS beside the dollar limit (the owner, 15/12: «وقف قبل 72 ساعة»). Display only: the same table, one more number the owner types.
 * Both limits empty = the verdict is «—» (null), never a guess. Either one that holds makes a run wronged. Invented numbers only.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, bankOf, buildBankTable, judgeRun, knownOf, videoState, type AdRun, type BankSettings, type SheetVideo } from "@/core/bank-table";

const typed = (over: Partial<BankSettings> = {}): BankSettings => ({
  ...DEFAULT_BANK,
  sheets: { SY: "sheetid-sy-xx", JO: null },
  words: { fresh: ["جديد"], running: ["شغّال"], done: ["تم"], ignore: [] },
  successLimit: 7.5,
  pixelFactor: 3,
  wrongedTimes: 2,
  ...over,
});
const run = (over: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "AA", number: 1, active: false, spendUsd: 15, purchases: 6, livedHours: 96, ...over });
const vid = (over: Partial<SheetVideo> = {}): SheetVideo => ({ country: "SY", product: "AA", number: 1, status: "تم", ...over });

describe("the wronged limit in hours", () => {
  it("empty by default, read from the saved setting, a bad number falls back to «not typed»", () => {
    expect(DEFAULT_BANK.wrongedHours).toBeNull();
    expect(bankOf({ wrongedHours: 72 }).wrongedHours).toBe(72);
    for (const bad of [0, -5, 9000, "72", null, undefined]) expect(bankOf({ wrongedHours: bad }).wrongedHours).toBeNull();
    expect(bankOf({}).wrongedHours).toBeNull();
  });
  it("a run that ran fewer hours than the limit is wronged, whatever it spent", () => {
    const s = typed({ wrongedHours: 72 });
    expect(judgeRun(run({ livedHours: 48, spendUsd: 500 }), s)).toBe("wronged");
    expect(judgeRun(run({ livedHours: 72 }), s)).toBe("won"); // exactly the limit is not «before»
    expect(judgeRun(run({ livedHours: 96 }), s)).toBe("won");
    expect(judgeRun(run({ livedHours: 96, purchases: 0 }), s)).toBe("failed");
  });
  it("no daily numbers for the run = it cannot be told («—»), never wronged by a guess", () => {
    const s = typed({ wrongedHours: 72 });
    expect(judgeRun(run({ livedHours: null }), s)).toBeNull();
    const { livedHours: _drop, ...bare } = run();
    expect(judgeRun(bare as AdRun, s)).toBeNull();
  });
  it("both limits empty: the verdict is «—», the video is «not placed» and the table says which number is missing", () => {
    const s = typed();
    expect(judgeRun(run({ livedHours: 10, spendUsd: 0.1 }), s)).toBeNull();
    const t = buildBankTable([vid()], [run()], s);
    expect(t.rows[0]).toMatchObject({ unknown: 1, won: 0, failed: 0 });
    expect(t.missing).toContain("wrongedLimit");
    expect(knownOf(s).won).toBe(false);
  });
  it("both typed: either one is enough, and the dollar limit still works alone as before", () => {
    const both = typed({ wrongedHours: 72, wrongedLimit: 2 });
    expect(judgeRun(run({ livedHours: 48, spendUsd: 50 }), both)).toBe("wronged"); // hours
    expect(judgeRun(run({ livedHours: 120, spendUsd: 1 }), both)).toBe("wronged"); // dollars
    expect(judgeRun(run({ livedHours: 120, spendUsd: 15 }), both)).toBe("won");
    expect(judgeRun(run({ livedHours: null, spendUsd: 1 }), both)).toBeNull(); // hours cannot be told: not guessed from the dollars
    const dollars = typed({ wrongedLimit: 2 });
    expect(judgeRun(run({ livedHours: null, spendUsd: 1 }), dollars)).toBe("wronged");
    expect(judgeRun(run({ livedHours: null, spendUsd: 15 }), dollars)).toBe("won");
  });
  it("it counts toward «wronged twice» and the settings let the columns show", () => {
    const s = typed({ wrongedHours: 72 });
    expect(videoState("تم", [run({ livedHours: 24, at: 1 }), run({ livedHours: 48, at: 2 })], s)).toBe("wronged_twice");
    expect(videoState("تم", [run({ livedHours: 24, at: 1 })], s)).toBe("up");
    expect(knownOf(s)).toMatchObject({ won: true, failed: true, wrongedTwice: true });
  });
});

describe("where the hours come from and where the owner types them", () => {
  it("the build reads the first and last day of each ad's daily numbers in the same query as the sums", () => {
    const src = readFileSync("src/server/bank-table.ts", "utf8");
    expect(src).toContain("_min: { date: true }, _max: { date: true }");
    expect(src).toContain("livedHours:");
  });
  it("the settings card has the field and keeps the dollars", () => {
    const ui = readFileSync("src/components/settings/bank-panel.tsx", "utf8");
    expect(ui).toContain("حد «المظلوم» (ساعات)");
    expect(ui).toContain("wrongedHours: h");
    expect(ui).toContain("حد «المظلوم» (دولار)"); // the dollars stay
  });
});

const door = vi.hoisted(() => ({ stored: null as unknown, saved: null as unknown }));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => ({ id: "u-owner", role: "OWNER", demo: false }) }));
vi.mock("@/server/settings", () => ({ getSetting: async () => door.stored, setSetting: async (_k: string, v: unknown) => void (door.saved = v) }));

describe("the settings door", () => {
  const body = (over: Record<string, unknown> = {}) => ({ sheets: { SY: null, JO: null }, columns: { number: "الرقم", product: "المنتج", status: "الحالة" }, words: { fresh: [], running: [], done: [] }, archived: {}, wrongedLimit: null, successLimit: null, pixelFactor: null, wrongedTimes: null, ...over });
  const put = async (b: unknown) => (await import("@/app/api/bank/route")).PUT(new Request("http://x/api/bank", { method: "PUT", body: JSON.stringify(b) }));
  beforeEach(() => {
    door.stored = { wrongedHours: 72 };
    door.saved = null;
  });
  it("saves the hours the owner typed, and an explicit empty clears them", async () => {
    expect((await put(body({ wrongedHours: 48 }))).status).toBe(200);
    expect((door.saved as { wrongedHours: number }).wrongedHours).toBe(48);
    expect((await put(body({ wrongedHours: null }))).status).toBe(200);
    expect((door.saved as { wrongedHours: number | null }).wrongedHours).toBeNull();
  });
  it("an older open screen that sends no hours never wipes the typed 72", async () => {
    expect((await put(body())).status).toBe(200);
    expect((door.saved as { wrongedHours: number }).wrongedHours).toBe(72);
  });
  it("a number the setting would drop is refused, not saved as empty (0.5 hours, 0, a negative, a word)", async () => {
    for (const bad of [0.5, 0, -3, 9000, "72"]) expect((await put(body({ wrongedHours: bad }))).status).toBe(400);
    expect(door.saved).toBeNull();
  });
});
