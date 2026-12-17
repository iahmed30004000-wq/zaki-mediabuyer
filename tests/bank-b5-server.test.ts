/** B5 · «حدّث الحالات» and the bank view on the server: conditional moves, one at a time, capped reads refused, the door owner-only. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, type AdRun } from "@/core/bank-table";
import { STARTING_BANK_FLOW } from "@/core/starting-values";

type Row = { id: string; vName: string; productCode: string; videoNumber: string | null; country: string | null; flowStatus: string | null; wrongedTimes: number; createdAt: Date };
const s = vi.hoisted(() => ({
  rows: [] as unknown[],
  runs: [] as unknown[],
  capped: false,
  flow: null as unknown,
  table: null as unknown,
  updates: [] as { where: Record<string, unknown>; data: Record<string, unknown> }[],
  count: null as number | null,
  fail: false,
  failAfter: 0,
  hold: false,
  release: (() => undefined) as () => void,
  owner: true,
  demo: false,
  audits: [] as unknown[],
  lives: [] as unknown[],
  creative: [] as unknown[],
  creativeFails: false,
}));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, c: { after: unknown }) => void s.audits.push({ action, after: c.after }) }));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: {
      findMany: async () => {
        if (s.hold) await new Promise<void>((go) => (s.release = go));
        return s.rows;
      },
      count: async () => s.rows.length,
      updateMany: async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (s.fail || (s.failAfter && s.updates.length >= s.failAfter)) throw new Error("db");
        s.updates.push(a);
        return { count: s.count ?? (typeof a.where.id === "string" ? 1 : (a.where.id as { in: string[] }).in.length) };
      },
    },
    setting: { upsert: async (a: { create: { key: string; value: unknown } }) => void s.lives.push(a.create) },
  },
}));
vi.mock("@/server/bank-links", () => ({ loadCreativeRuns: async () => { if (s.creativeFails) throw new Error("db"); return { runs: s.creative, linked: 0 }; } }));
vi.mock("@/server/bank-table", () => ({ loadAdRuns: async () => ({ runs: s.runs, capped: s.capped }) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k === "bank.flow" ? s.flow : s.table) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!s.owner) throw new (await orig<typeof import("@/server/auth")>()).HttpError(403, "no");
    return { id: "o", role: "OWNER", demo: s.demo };
  },
}));

import { loadBankView, refreshStates, StatesError } from "@/server/bank-states";
import { POST } from "@/app/api/bank/states/route";

const row = (o: Partial<Row> = {}): Row => ({ id: "a", vName: "KAMAAEYE_V183_20260101_MUSE", productCode: "KAMAAEYE", videoNumber: "V183", country: "SY", flowStatus: "in_ad", wrongedTimes: 0, createdAt: new Date("2026-01-01"), ...o });
const run = (o: Partial<AdRun> = {}): AdRun => ({ country: "SY", product: "KAMAAEYE", number: 183, active: false, spendUsd: 30, purchases: 14, livedHours: 120, at: 1, ...o });
const NOW = new Date("2026-12-16T10:00:00Z");

beforeEach(() => {
  Object.assign(s, { rows: [row()], runs: [run()], capped: false, flow: { successMinSales: null }, table: { ...DEFAULT_BANK, wrongedHours: 72, wrongedLimit: 5, successLimit: 3, pixelFactor: 1.16 }, updates: [], count: null, fail: false, failAfter: 0, hold: false, owner: true, demo: false, audits: [], lives: [], creative: [], creativeFails: false });
});

describe("refreshStates", () => {
  it("moves a finished winning video, conditional on the status it read", async () => {
    const r = await refreshStates(NOW);
    expect(r).toMatchObject({ checked: 1, changed: 1, skipped: 0 });
    expect(r.moves[0]).toMatchObject({ from: "in_ad", to: "success", name: "KAMAAEYE_V183_20260101_MUSE" });
    expect(s.updates[0]?.where).toEqual({ id: { in: ["a"] }, flowStatus: "in_ad", wrongedTimes: 0 });
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "success", flowStatusAt: NOW });
  });
  it("a move the database refuses (already moved) is skipped, not counted", async () => {
    s.count = 0;
    expect(await refreshStates(NOW)).toMatchObject({ changed: 0, skipped: 1 });
  });
  it("the wronged limit is the bank's own, per country: wronged once more at limit 2, failed for good at limit 1", async () => {
    s.rows = [row({ wrongedTimes: 1 })];
    s.runs = [run({ livedHours: 24, spendUsd: 40 })];
    s.flow = { maxWrongedTimes: 2 };
    await refreshStates(NOW);
    expect(s.updates[0]).toMatchObject({ where: { wrongedTimes: 1 }, data: { flowStatus: "wronged", wrongedTimes: 2 } });
    s.updates = [];
    s.flow = { successMinSales: null };
    await refreshStates(NOW);
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "failed" });
  });
  it("same kind of move is one write, and a wronged video coming back to an ad stamps the ad time", async () => {
    s.rows = [row({ id: "a", flowStatus: "new" }), row({ id: "b", flowStatus: "new" }), row({ id: "c", videoNumber: "V9", flowStatus: "wronged", wrongedTimes: 1 })];
    s.runs = [run({ active: true }), run({ active: true, number: 9 })];
    const r = await refreshStates(NOW);
    expect(r.changed).toBe(3);
    expect(s.updates).toHaveLength(2);
    expect(s.updates.every((u) => u.data.lastAdAt === NOW)).toBe(true);
  });
  it("a database failure part-way says so and is safe to repeat", async () => {
    s.rows = [row({ id: "a", flowStatus: "new" })];
    s.runs = [run({ active: true })];
    s.fail = true;
    await expect(refreshStates(NOW)).rejects.toBeInstanceOf(StatesError);
  });
  it("D338: the same pass leaves each video's whole life (ads, real orders, spend) for the bank page, one row, even when nothing moves", async () => {
    s.runs = [run({ product: "KAMAAEYE", number: 183, spendUsd: 100, purchases: 58, livedHours: 48 }), run({ spendUsd: 50, purchases: 29, livedHours: 24 }), run({ livedHours: null, spendUsd: 999, purchases: 999 })];
    await refreshStates(NOW);
    expect(s.lives).toHaveLength(1);
    expect(s.lives[0]).toMatchObject({ key: "bank.lives", value: { builtAt: NOW.toISOString(), lives: { "KAMAAEYE|183|SY": { uses: 2, orders: 75, spendUsd: 150 } } } });
  });
  it("no videos to look at: the ads are not even read", async () => {
    s.rows = [];
    s.capped = true;
    expect(await refreshStates(NOW)).toMatchObject({ checked: 0, changed: 0 });
  });
  it("with no saved flow the owner's 200 sales applies: a cheap video with 12 real orders stays in the ad", async () => {
    s.flow = STARTING_BANK_FLOW;
    expect(await refreshStates(NOW)).toMatchObject({ changed: 0 });
    expect(s.updates).toEqual([]);
  });
  it("a country's own sales limit reaches the judgement", async () => {
    s.flow = { countries: { sy: { successMinSales: 10 } } };
    await refreshStates(NOW);
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "success" });
  });
  it("a new video with an ad goes to in_ad and stamps the ad time", async () => {
    s.rows = [row({ flowStatus: "new" })];
    s.runs = [run({ active: true })];
    await refreshStates(NOW);
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "in_ad", lastAdAt: NOW });
  });
  it("a video with no number and no ad joined to it is read and stays where it is", async () => {
    s.rows = [row({ videoNumber: null, vName: "YUVA-261208-M13", productCode: "YUVA" })];
    expect(await refreshStates(NOW)).toMatchObject({ checked: 1, changed: 0 });
    expect(s.updates).toEqual([]);
  });
  it("a capped ad read is refused whole", async () => {
    s.capped = true;
    await expect(refreshStates(NOW)).rejects.toBeInstanceOf(StatesError);
    expect(s.updates).toEqual([]);
  });
  it("more videos than the bound is refused whole", async () => {
    s.rows = Array.from({ length: 5001 }, (_, i) => row({ id: `i${i}` }));
    await expect(refreshStates(NOW)).rejects.toBeInstanceOf(StatesError);
  });
  it("one pass at a time, and the flag is released after", async () => {
    s.hold = true;
    const first = refreshStates(NOW);
    await new Promise((r) => setTimeout(r, 5));
    await expect(refreshStates(NOW)).rejects.toBeInstanceOf(StatesError);
    s.release();
    await first;
    s.hold = false;
    await expect(refreshStates(NOW)).resolves.toBeTruthy();
  });
});

describe("D369 · a video with no number of its own", () => {
  const final = (o: Partial<Row> = {}) => row({ id: "f", videoNumber: null, vName: "YUVA-261208-M13", productCode: "YUVA", country: null, flowStatus: "new", ...o });
  const viaAd = (o: Partial<AdRun> = {}): AdRun => ({ bankId: "f", country: "JO", product: "YUVA", number: 0, active: true, spendUsd: 5, purchases: 2, livedHours: 48, at: 1, ...o });
  it("its ads are joined through its creative: it starts, and its country is the ads' (written only while it has none)", async () => {
    s.rows = [final()];
    s.runs = [];
    s.creative = [viaAd()];
    const r = await refreshStates(NOW);
    expect(r).toMatchObject({ checked: 1, changed: 1, countries: 1 });
    expect(s.updates).toContainEqual({ where: { id: { in: ["f"] }, country: null }, data: { country: "JO" } });
    expect(r.moves[0]).toMatchObject({ from: "new", to: "in_ad" });
  });
  it("ads in two countries give it no country and no move (never a guess)", async () => {
    s.rows = [final()];
    s.runs = [];
    s.creative = [viaAd(), viaAd({ country: "SY" })];
    const r = await refreshStates(NOW);
    expect(r).toMatchObject({ checked: 1, changed: 0, countries: 0 });
    expect(s.updates).toEqual([]);
  });
  it("a video that already has a country keeps it and is moved only by the ads of THAT country", async () => {
    s.rows = [final({ country: "SY" })];
    s.runs = [];
    s.creative = [viaAd({ country: "JO" })];
    // the creative run carries the row's id, so it counts: the country on the row is the owner's, never overwritten
    const r = await refreshStates(NOW);
    expect(r.countries).toBe(0);
    expect(s.updates.some((u) => (u.data as { country?: string }).country)).toBe(false);
  });
  it("a country that is only the name rule's guess (the campaign says no market) is never written", async () => {
    s.rows = [final()];
    s.runs = [];
    s.creative = [viaAd({ inferred: true })];
    const r = await refreshStates(NOW);
    expect(r.countries).toBe(0);
    expect(s.updates.some((u) => (u.data as { country?: string }).country)).toBe(false);
  });
  it("an old row that says «uploaded» is taken as «new» only once an ad is joined to it", async () => {
    s.rows = [final({ flowStatus: null, status: "uploaded" } as never)];
    s.runs = [];
    s.creative = [];
    await refreshStates(NOW);
    expect(s.updates.some((u) => (u.data as { flowStatus?: string }).flowStatus === "new")).toBe(false);
    s.updates = [];
    s.creative = [viaAd()];
    await refreshStates(NOW);
    expect(s.updates.some((u) => (u.data as { flowStatus?: string }).flowStatus === "new")).toBe(true);
  });
  it("a failed read of the creatives stops the pass before it writes anything (no lives that show those videos as never used)", async () => {
    s.rows = [final()];
    s.creativeFails = true;
    await expect(refreshStates(NOW)).rejects.toBeInstanceOf(StatesError);
    expect(s.updates).toEqual([]);
    expect(s.lives).toEqual([]);
  });
  it("an old row nobody gave a state starts as «new» (only while it has none)", async () => {
    s.rows = [final({ flowStatus: null })];
    s.runs = [];
    s.creative = [];
    await refreshStates(NOW);
    expect(s.updates[0]).toEqual({ where: { id: { in: ["f"] }, flowStatus: null }, data: { flowStatus: "new", flowStatusAt: NOW } });
  });
});

describe("loadBankView", () => {
  it("counts videos with no country apart and gives a bar per pair", async () => {
    s.flow = { slots: [{ product: "KAMAAEYE", country: "SY", slots: 100 }] };
    s.rows = [row({ flowStatus: "new" }), row({ id: "b", country: null, flowStatus: "new" })];
    const v = await loadBankView(NOW);
    expect(v.noCountry).toBe(1);
    expect(v.cut).toBe(false);
    expect(v.rows.length).toBeGreaterThanOrEqual(1);
    expect(v.rows[0]).toMatchObject({ product: "KAMAAEYE", country: "SY" });
  });
  it("an empty bank is an empty view", async () => {
    s.rows = [];
    expect(await loadBankView(NOW)).toMatchObject({ rows: [], noCountry: 0, cut: false });
  });
});

describe("POST /api/bank/states", () => {
  it("owner only", async () => {
    s.owner = false;
    expect((await POST(new Request("http://x/api/bank/states", { method: "POST" }))).status).toBe(403);
    expect(s.updates).toEqual([]);
  });
  it("demo is refused", async () => {
    s.demo = true;
    expect((await POST(new Request("http://x/api/bank/states", { method: "POST" }))).status).toBe(409);
  });
  it("writes one audit row of counts only", async () => {
    await POST(new Request("http://x/api/bank/states", { method: "POST" }));
    expect(s.audits).toEqual([{ action: "bank.states_refresh", after: { checked: 1, changed: 1, skipped: 0 } }]);
  });
  it("a pass that stopped part-way still audits what it moved", async () => {
    s.rows = [row({ id: "a", flowStatus: "new" }), row({ id: "b", videoNumber: "V9", flowStatus: "in_ad" })];
    s.runs = [run({ active: true }), run({ number: 9 })];
    s.failAfter = 1;
    expect((await POST(new Request("http://x/api/bank/states", { method: "POST" }))).status).toBe(409);
    expect(s.audits).toEqual([{ action: "bank.states_refresh", after: { changed: 1, partial: true } }]);
  });
  it("answers the report", async () => {
    const r = await POST(new Request("http://x/api/bank/states", { method: "POST" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, changed: 1 });
  });
  it("a refused pass is a 409 sentence", async () => {
    s.capped = true;
    expect((await POST(new Request("http://x/api/bank/states", { method: "POST" }))).status).toBe(409);
  });
  it("the page's automatic ask (`?auto=1`) is held back when the last count is younger than ten minutes, and the owner's own press never is", async () => {
    // the settings mock answers every key but «bank.flow» with the same object, so the stored count's time is set on it
    const saved = s.table;
    s.table = { ...(saved as object), builtAt: new Date().toISOString(), lives: {} };
    const held = await POST(new Request("http://x/api/bank/states?auto=1", { method: "POST" }));
    expect(await held.json()).toMatchObject({ ok: true, skipped: true });
    const press = await POST(new Request("http://x/api/bank/states", { method: "POST" }));
    expect(((await press.json()) as { skipped?: unknown }).skipped).not.toBe(true);
    s.table = saved;
  });
});
