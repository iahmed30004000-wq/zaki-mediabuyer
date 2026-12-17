/** D369 · the server half of the bank's data: the folder gives the maker (also to a video the bank already holds with none), the joins through the creative, and the worker job that moves the states by itself. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  assets: [] as { crCode: string; driveFileId: string }[],
  ads: [] as unknown[],
  bank: [] as unknown[],
  insight: [] as unknown[],
  nameRuns: [] as unknown[],
  orders: [] as unknown[],
  states: null as unknown,
  statesError: null as Error | null,
  lives: null as unknown,
}));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: { findMany: async () => s.bank },
    creativeAsset: { findMany: async () => s.assets },
    ad: { findMany: async () => s.ads },
    insightDaily: { groupBy: async () => s.insight },
    attributedOrder: { groupBy: async () => s.orders },
  },
}));
vi.mock("@/server/counted-orders", () => ({ countedFilter: async () => ({}) }));
vi.mock("@/server/money", () => ({ spendConverter: async () => ({ usd: (r: { spend: number | null }) => ({ usd: r.spend === null ? null : { toNumber: () => r.spend } }) }) }));
vi.mock("@/server/bank-table", () => ({ loadAdRuns: async () => ({ runs: s.nameRuns, capped: false }), realOrdersOf: async (ids: string[]) => new Map(ids.map((i) => [i, (s.orders as { adId: string; n: number }[]).find((o) => o.adId === i)?.n ?? 0])) }));
vi.mock("@/server/settings", () => ({ getSetting: async () => s.lives }));
vi.mock("@/server/bank-states", async () => {
  class StatesError extends Error {}
  return { StatesError, refreshStates: async () => { if (s.statesError) throw s.statesError; return s.states; } };
});

import { loadCreativeRuns } from "@/server/bank-links";
import { runFinalsRead, type FinalsDrive, type FinalsStore } from "@/server/bank-finals";
import { statesSlot, syncBankStates } from "@/jobs/bank-states";
import { StatesError } from "@/server/bank-states";
import { WORKER_JOB_KEYS } from "@/core/worker-jobs";

beforeEach(() => Object.assign(s, { assets: [], ads: [], bank: [], insight: [], nameRuns: [], orders: [], states: { checked: 3, changed: 1, skipped: 0, countries: 2, moves: [] }, statesError: null, lives: null }));

const ad = (o: Record<string, unknown> = {}) => ({ metaId: "ad1", name: "CR00112_H01", status: "ACTIVE", creativeCode: "CR00112", startTime: new Date("2026-12-10"), createdAt: new Date("2026-12-09"), adSet: { name: "AS12", pageCode: "SP", campaign: { name: "x", parsedMarket: "JO", account: { market: "SY" } } }, ...o });

describe("a final video's ads, through its creative", () => {
  it("Drive file → creative → ads: the run carries the row's id, the CAMPAIGN's market, the ad set and the page", async () => {
    s.bank = [{ id: "b1", vName: "YUVA-261208-M13", productCode: "yuva", driveFileId: "FILE1" }];
    s.assets = [{ crCode: "CR00112", driveFileId: "FILE1" }];
    s.ads = [ad()];
    s.insight = [{ objectId: "ad1", currency: "USD", source: "api", _sum: { spend: 20, purchases: 6 }, _min: { date: new Date("2026-12-10") }, _max: { date: new Date("2026-12-12") } }];
    const { runs, linked } = await loadCreativeRuns();
    expect(linked).toBe(1);
    expect(runs).toEqual([expect.objectContaining({ bankId: "b1", country: "JO", product: "YUVA", active: true, spendUsd: 20, purchases: 6, livedHours: 72, adset: "AS12", page: "SP", realOrders: 0 })]);
  });
  it("an ad in a campaign that says no market falls back to the name rule; a video no creative is registered for is not joined", async () => {
    s.bank = [{ id: "b1", vName: "YUVA-261208-M13", productCode: "YUVA", driveFileId: "FILE1" }, { id: "b2", vName: "YUVA-261208-M14", productCode: "YUVA", driveFileId: "FILE2" }];
    s.assets = [{ crCode: "CR00112", driveFileId: "FILE1" }];
    s.ads = [ad({ adSet: { name: "AS12", pageCode: null, campaign: { name: "JO_x", parsedMarket: null, account: { market: null } } } })];
    const { runs } = await loadCreativeRuns();
    expect(runs.map((r) => [r.bankId, r.country])).toEqual([["b1", "JO"]]);
  });
  it("a video with no creative but a V number in its name is joined by the ads' names, in any country", async () => {
    s.bank = [{ id: "b3", vName: "YUVA_V12", productCode: "YUVA", driveFileId: null }];
    s.nameRuns = [{ country: "SY", product: "YUVA", number: 12, active: false, spendUsd: 1, purchases: 1 }, { country: "SY", product: "YUVA", number: 13, active: false, spendUsd: 1, purchases: 1 }];
    const { runs } = await loadCreativeRuns();
    expect(runs.map((r) => [r.bankId, r.number])).toEqual([["b3", 12]]);
  });
});

describe("the folder gives the maker, also to a video the bank already holds with none", () => {
  const tree: Record<string, { id: string; name: string; folder: boolean }[]> = { ROOT_MUSE_01: [{ id: "FILE_000001", name: "YUVA-261208-X13.mp4", folder: false }, { id: "FILE_000002", name: "YUVA-261208-X14.mp4", folder: false }] };
  const drive: FinalsDrive = { list: async (f) => tree[f] ?? [] };
  it("new videos take the folder's maker; a known one with no maker is filled; a known one with a maker is left alone", async () => {
    const added: { vName: string; maker: unknown }[] = [];
    const filled: string[] = [];
    const store: FinalsStore = { known: async () => new Set(["YUVA-261208-X14"]), noMaker: async () => new Set(["YUVA-261208-X14"]), fillMakers: async (_m, n) => void filled.push(...n), add: async (r) => (added.push({ vName: r.vName, maker: r.maker }), true) };
    await runFinalsRead(drive, store, ["ROOT_MUSE_01"], null, new Date(), 45_000, { ROOT_MUSE_01: "muse" });
    expect(added).toEqual([{ vName: "YUVA-261208-X13", maker: "muse" }]);
    expect(filled).toEqual(["YUVA-261208-X14"]);
    const filled2: string[] = [];
    await runFinalsRead(drive, { ...store, noMaker: async () => new Set<string>(), fillMakers: async (_m, n) => void filled2.push(...n) }, ["ROOT_MUSE_01"], null, new Date(), 45_000, { ROOT_MUSE_01: "muse" });
    expect(filled2).toEqual([]);
    // no folder maker typed: nothing is guessed
    const filled3: string[] = [];
    await runFinalsRead(drive, { ...store, fillMakers: async (_m, n) => void filled3.push(...n) }, ["ROOT_MUSE_01"], null, new Date(), 45_000, {});
    expect(filled3).toEqual([]);
  });
});

describe("bank.states — the states move by themselves", () => {
  it("runs the button's pass and reports counts; a pass already running is waited for, not doubled; any other failure is the job's failure", async () => {
    expect(await syncBankStates(new Date())).toEqual({ checked: 3, changed: 1, skipped: 0, countries: 2 });
    s.statesError = new StatesError("التحديث شغّال هلق، استنى شوي");
    expect(await syncBankStates(new Date())).toEqual({ skipped: "another pass is running" });
    // a pass that finished a moment ago (the button's, from the other process) is not repeated
    s.statesError = null;
    s.lives = { builtAt: new Date(Date.now() - 60_000).toISOString() };
    expect(await syncBankStates(new Date())).toEqual({ skipped: "a pass finished a moment ago" });
    s.lives = null;
    s.statesError = new Error("db down");
    await expect(syncBankStates(new Date())).rejects.toThrow("db down");
  });
  it("the slot follows the owner's interval and the job is on the worker's list (so he can switch it off)", () => {
    const t = new Date("2026-12-17T10:00:00Z");
    expect(statesSlot(t, 30)).toBe(statesSlot(new Date(t.getTime() + 1_000), 30));
    expect(statesSlot(t, 30)).not.toBe(statesSlot(new Date(t.getTime() + 30 * 60_000), 30));
    expect(WORKER_JOB_KEYS).toContain("bank.states");
  });
});

describe("a row that came another way gets its maker from the folder its Drive file (or its name) sits in", () => {
  it("by the file id first, then by the name; only rows that still have none; only for a folder with a typed maker", async () => {
    const tree: Record<string, { id: string; name: string; folder: boolean }[]> = { ROOT_MUSE_01: [{ id: "FILE_A", name: "Cliarden_V115.mp4", folder: false }, { id: "FILE_B", name: "Cliarden_V116.mp4", folder: false }, { id: "FILE_C", name: "Cliarden_V117.mp4", folder: false }], ROOT_OTHER_1: [{ id: "FILE_D", name: "Other_V1.mp4", folder: false }] };
    const drive: FinalsDrive = { list: async (f) => tree[f] ?? [] };
    const filled: { maker: string; by: string; values: string[] }[] = [];
    const store: FinalsStore = { known: async () => new Set(), add: async () => true, openMakers: async () => ({ files: new Set(["FILE_A", "FILE_D"]), names: new Set(["Cliarden_V116"]) }), fillMakersBy: async (maker, by, values) => void filled.push({ maker, by, values }) };
    await runFinalsRead(drive, store, ["ROOT_MUSE_01", "ROOT_OTHER_1"], null, new Date(), 45_000, { ROOT_MUSE_01: "muse" });
    expect(filled).toEqual([{ maker: "muse", by: "file", values: ["FILE_A"] }, { maker: "muse", by: "name", values: ["Cliarden_V116"] }]);
  });
});
