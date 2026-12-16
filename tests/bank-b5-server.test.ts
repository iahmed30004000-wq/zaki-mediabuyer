/** B5 · «حدّث الحالات» and the bank view on the server: conditional moves, one at a time, capped reads refused, the door owner-only. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BANK, type AdRun } from "@/core/bank-table";

type Row = { id: string; vName: string; productCode: string; videoNumber: string | null; country: string | null; flowStatus: string | null; wrongedTimes: number; createdAt: Date };
const s = vi.hoisted(() => ({
  rows: [] as unknown[],
  runs: [] as unknown[],
  capped: false,
  flow: null as unknown,
  table: null as unknown,
  updates: [] as { where: Record<string, unknown>; data: Record<string, unknown> }[],
  count: 1,
  hold: false,
  release: (() => undefined) as () => void,
  owner: true,
  demo: false,
}));
vi.mock("@/server/db", () => ({
  db: {
    videoBankItem: {
      findMany: async () => {
        if (s.hold) await new Promise<void>((go) => (s.release = go));
        return s.rows;
      },
      updateMany: async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        s.updates.push(a);
        return { count: s.count };
      },
    },
  },
}));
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
  Object.assign(s, { rows: [row()], runs: [run()], capped: false, flow: null, table: { ...DEFAULT_BANK, wrongedHours: 72, wrongedLimit: 5, successLimit: 3, pixelFactor: 1.16 }, updates: [], count: 1, hold: false, owner: true, demo: false });
});

describe("refreshStates", () => {
  it("moves a finished winning video, conditional on the status it read", async () => {
    const r = await refreshStates(NOW);
    expect(r).toMatchObject({ checked: 1, changed: 1, skipped: 0 });
    expect(r.moves[0]).toMatchObject({ from: "in_ad", to: "success", name: "KAMAAEYE_V183_20260101_MUSE" });
    expect(s.updates[0]?.where).toEqual({ id: "a", flowStatus: "in_ad" });
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "success", flowStatusAt: NOW });
  });
  it("a move the database refuses (already moved) is skipped, not counted", async () => {
    s.count = 0;
    expect(await refreshStates(NOW)).toMatchObject({ changed: 0, skipped: 1 });
  });
  it("a new video with an ad goes to in_ad and stamps the ad time", async () => {
    s.rows = [row({ flowStatus: "new" })];
    s.runs = [run({ active: true })];
    await refreshStates(NOW);
    expect(s.updates[0]?.data).toMatchObject({ flowStatus: "in_ad", lastAdAt: NOW });
  });
  it("nothing moves with no change; a video with no number is not read", async () => {
    s.rows = [row({ videoNumber: null })];
    expect(await refreshStates(NOW)).toMatchObject({ checked: 0, changed: 0 });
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
    expect((await POST()).status).toBe(403);
    expect(s.updates).toEqual([]);
  });
  it("demo is refused", async () => {
    s.demo = true;
    expect((await POST()).status).toBe(409);
  });
  it("answers the report", async () => {
    const r = await POST();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, changed: 1 });
  });
  it("a refused pass is a 409 sentence", async () => {
    s.capped = true;
    expect((await POST()).status).toBe(409);
  });
});
