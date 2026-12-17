/** B6 · the successes of the bank: the sales condition, the lifetime numbers, the analysis, the screen's door. */
import { STARTING_BANK_FLOW } from "@/core/starting-values";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, type AdRun, type BankSettings } from "@/core/bank-table";
import { analyseSuccesses, enoughSales, lifetimeOf, type SuccessRow } from "@/core/bank-success";
import { DEFAULT_FLOW, flowAt, parseFlow } from "@/core/bank-flow";
import { docOfForm, flowDocSchema, formOfFlow } from "@/core/bank-flow-form";
import { nextStates, type StateItem } from "@/core/bank-states";

const S: BankSettings = { ...DEFAULT_BANK, wrongedHours: 72, wrongedLimit: 5, successLimit: 3, pixelFactor: 1.16 };
const run = (o: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "KAMAAEYE", number: 183, active: false, spendUsd: 30, purchases: 14, livedHours: 120, at: 1, ...o });
const item = (o: Partial<StateItem> = {}): StateItem => ({ id: "a", product: "KAMAAEYE", number: 183, country: "SY", status: "in_ad", wrongedTimes: 0, ...o });

describe("the owner's sales limit is a setting, 200 to start", () => {
  it("starts at 200, is editable per country and per season, and null means no condition", () => {
    // the 200 is the setting's own starting value (src/core/starting-values.ts), not a number in the reader: nothing stored = no condition
    expect(parseFlow(null).base.successMinSales).toBeNull();
    expect(parseFlow(STARTING_BANK_FLOW).base.successMinSales).toBe(200);
    const f = parseFlow({ successMinSales: 100, countries: { jo: { successMinSales: 50 } }, seasons: [{ name: "x", from: "01-01", to: "12-31", successMinSales: null }] });
    expect(flowAt(f, "2026-12-16").successMinSales).toBeNull();
    expect(flowAt(parseFlow({ successMinSales: 100, countries: { jo: { successMinSales: 50 } } }), "2026-12-16", "JO").successMinSales).toBe(50);
    expect(flowAt(parseFlow({ successMinSales: 100 }), "2026-12-16", "SY").successMinSales).toBe(100);
    expect(parseFlow({ successMinSales: -3 }).base.successMinSales).toBe(DEFAULT_FLOW.successMinSales);
  });
  it("the door takes it, refuses a fraction, and the form gives it back equal", () => {
    expect(flowDocSchema.safeParse({ successMinSales: 150 }).success).toBe(true);
    expect(flowDocSchema.safeParse({ successMinSales: 1.5 }).success).toBe(false);
    const form = formOfFlow(parseFlow({ successMinSales: 150, wrongedSlots: 3 }));
    expect(form.base.sales).toBe("150");
    const out = docOfForm(form);
    expect(out.ok && parseFlow(out.doc).base.successMinSales).toBe(150);
    const empty = docOfForm({ ...form, base: { ...form.base, sales: "" } });
    expect(empty.ok && parseFlow(empty.doc).base.successMinSales).toBeNull();
    expect(docOfForm({ ...form, base: { ...form.base, sales: "12x" } }).ok).toBe(false);
  });
});

describe("a cheap run is a success only with enough real orders", () => {
  const one = (i: StateItem[], r: AdRun[], min: number | null) => nextStates(i, r, S, () => 1, () => min);
  it("14 purchases = 12 real orders: below 200 it waits, at the limit it is a success, with no limit typed it is a success", () => {
    expect(one([item()], [run()], 200)).toEqual([]);
    expect(one([item()], [run()], 12)[0]).toMatchObject({ to: "success" });
    expect(one([item()], [run()], 13)).toEqual([]);
    expect(one([item()], [run()], null)[0]).toMatchObject({ to: "success" });
  });
  it("the orders are over the video's whole life: two runs add up", () => {
    const two = [run({ at: 1, purchases: 100 }), run({ at: 2, purchases: 140, spendUsd: 30 })];
    expect(one([item()], two, 200)[0]).toMatchObject({ to: "success" });
  });
  it("an unknown figure is never enough", () => {
    expect(one([item()], [run({ purchases: null })], 200)).toEqual([]);
  });
  it("a failed or wronged judgement does not look at the sales", () => {
    expect(one([item()], [run({ spendUsd: 60, purchases: 2 })], 200)[0]).toMatchObject({ to: "failed" });
  });
  it("with no limit passed (as before B6) nothing changes", () => {
    expect(nextStates([item()], [run()], S, () => 1)[0]).toMatchObject({ to: "success" });
  });
});

describe("the numbers of one video", () => {
  it("sums the runs; one unknown makes the total unknown, never a smaller sum", () => {
    expect(lifetimeOf([run({ purchases: 58, spendUsd: 10, livedHours: 24 }), run({ purchases: 58, spendUsd: 20, livedHours: 48 })], 1.16)).toEqual({ orders: 100, spendUsd: 30, hours: 72 });
    expect(lifetimeOf([run(), run({ purchases: null })], 1.16).orders).toBeNull();
    expect(lifetimeOf([run({ spendUsd: null })], 1.16).spendUsd).toBeNull();
    expect(lifetimeOf([run({ livedHours: null })], 1.16).hours).toBeNull();
    expect(lifetimeOf([], 1.16)).toEqual({ orders: null, spendUsd: null, hours: null });
    expect(lifetimeOf([run()], null).orders).toBeNull();
    expect(lifetimeOf([run()], 0).orders).toBeNull();
  });
  it("enough sales", () => {
    expect([enoughSales(300, 200), enoughSales(200, 200), enoughSales(199, 200), enoughSales(null, 200), enoughSales(null, null), enoughSales(0, null)]).toEqual([true, true, false, false, true, true]);
  });
});

const row = (o: Partial<SuccessRow> = {}): SuccessRow => ({ id: "a", name: "KAMAAEYE_V183_20260101_MUSE", product: "KAMAAEYE", country: "SY", maker: "muse", orders: 300, spendUsd: 600, hours: 240, ...o });

describe("the analysis of the successes", () => {
  it("groups by product and country with counts, orders, cost per order, hours and makers", () => {
    const g = analyseSuccesses([row({ id: "a" }), row({ id: "b", name: "B", orders: 100, spendUsd: 100, hours: 120, maker: "shabab" }), row({ id: "c", product: "OTHER", country: "JO" })]);
    expect(g.map((x) => [x.product, x.country, x.count])).toEqual([["KAMAAEYE", "SY", 2], ["OTHER", "JO", 1]]);
    expect(g[0]).toMatchObject({ orders: 400, costPerOrder: 700 / 400, avgHours: 180, makers: { muse: 1, shabab: 1 } });
  });
  it("unknown figures are never zero", () => {
    const g = analyseSuccesses([row({ orders: null, spendUsd: null, hours: null, maker: null })]);
    expect(g[0]).toMatchObject({ orders: 0, costPerOrder: null, avgHours: null, makers: { "—": 1 } });
  });
  it("the best three by orders then lower cost then name, the same in any input order", () => {
    const rows = [row({ id: "a", name: "A", orders: 100 }), row({ id: "b", name: "B", orders: 500 }), row({ id: "c", name: "C", orders: 500, spendUsd: 100 }), row({ id: "d", name: "D", orders: 300 }), row({ id: "e", name: "E", orders: null })];
    const want = ["C", "B", "D"];
    expect(analyseSuccesses(rows)[0]!.best.map((x) => x.name)).toEqual(want);
    expect(analyseSuccesses([...rows].reverse())[0]!.best.map((x) => x.name)).toEqual(want);
  });
  it("case and a missing country do not split or lose a group", () => {
    const g = analyseSuccesses([row({ product: "kamaaeye", country: "sy" }), row({ id: "z", country: null })]);
    expect(g.map((x) => [x.country, x.count])).toEqual([[null, 1], ["SY", 1]]);
  });
});

type Row = { id: string; vName: string; job: string; productCode: string; videoNumber: string | null; country: string | null; maker: string | null };
const s = vi.hoisted(() => ({ rows: [] as unknown[], total: 0, runs: [] as unknown[], capped: false, owner: true, demo: false, table: null as unknown }));
vi.mock("@/server/db", () => ({ db: { videoBankItem: { findMany: async () => s.rows, count: async () => s.total } } }));
vi.mock("@/server/bank-table", () => ({ loadAdRuns: async () => ({ runs: s.runs, capped: s.capped }) }));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.table }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: s.demo };
  },
}));
import { GET } from "@/app/api/bank/successes/route";
const dbRow = (o: Partial<Row> = {}): Row => ({ id: "a", vName: "KAMAAEYE_V183_20260101_MUSE", job: "bank", productCode: "KAMAAEYE", videoNumber: "V183", country: "SY", maker: "muse", ...o });

describe("GET /api/bank/successes", () => {
  beforeEach(() => Object.assign(s, { rows: [dbRow()], total: 1, runs: [run({ purchases: 290 })], capped: false, owner: true, demo: false, table: { ...DEFAULT_BANK, pixelFactor: 1.16 } }));
  it("gives the analysis with the key a video request needs", async () => {
    const r = await GET();
    expect(r.status).toBe(200);
    const b = (await r.json()) as { groups: { best: { key: string; orders: number }[] }[]; total: number };
    expect(b.total).toBe(1);
    expect(b.groups[0]!.best[0]).toMatchObject({ key: "bank|KAMAAEYE_V183_20260101_MUSE" });
    expect(b.groups[0]!.best[0]!.orders).toBeCloseTo(250, 6);
  });
  it("a success whose ads are not found is still listed, with the figures unknown", async () => {
    s.runs = [];
    const b = (await (await GET()).json()) as { groups: { best: { orders: number | null }[] }[] };
    expect(b.groups[0]!.best[0]!.orders).toBeNull();
  });
  it("no successes: nothing is read from the ads", async () => {
    s.rows = [];
    s.total = 0;
    s.capped = true;
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ groups: [], total: 0 });
  });
  it("an ad that never delivered is not part of the video's life, as in the judgement", async () => {
    s.runs = [run({ purchases: 290 }), run({ purchases: null, spendUsd: 0, livedHours: null, at: 2 })];
    const b = (await (await GET()).json()) as { groups: { best: { orders: number | null }[] }[] };
    expect(b.groups[0]!.best[0]!.orders).toBeCloseTo(250, 6);
  });
  it("owner only, demo refused, capped ads refused", async () => {
    s.owner = false;
    expect((await GET()).status).toBe(403);
    s.owner = true;
    s.demo = true;
    expect((await GET()).status).toBe(409);
    s.demo = false;
    s.capped = true;
    expect((await GET()).status).toBe(409);
  });
});
