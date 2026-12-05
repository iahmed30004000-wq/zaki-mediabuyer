/**
 * D204 · the rebuild goes on from where it stopped, in smaller windows for a big account, and says WHY it failed:
 * one day that is still too much is asked with a smaller page; the days that come in are kept at once (coverage) and worked out even when another day fails; a new attempt asks only for the missing days;
 * a window whose Meta total could not be read is not «covered»; the error of a failed attempt stays while the next one runs.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gapsOf } from "@/core/coverage";
import { briefStats } from "@/core/one-time";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, any>, settings: {} as Record<string, unknown> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const clock = () => new Date();
  h.db = Object.assign(base, {
    adSet: makeTable(() => ({}), [["metaId"]], clock),
    ad: makeTable(() => ({}), [["metaId"]], clock),
    productAlias: makeTable(() => ({}), [], clock),
    productEconomics: makeTable(() => ({}), [["productCode"]], clock),
    reviewIssue: makeTable(() => ({ status: "open" }), [], clock),
    insightDaily: makeTable(() => ({}), [["level", "objectId", "date"]], clock),
    apiUsage: makeTable(() => ({}), [], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : k === "attribution.window" ? "7d_click" : []) }));

import { syncInsights } from "@/jobs/meta-sync";
import { MetaClient } from "@/meta/client";

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const row = (day: string, spend: string) => ({ ad_id: "ad1", ad_name: "إعلان", adset_id: "as1", adset_name: "جمهور", campaign_id: "c1", campaign_name: "حملة", date_start: day, date_stop: day, spend, impressions: "10", inline_link_clicks: "1" });
const tooBig = () => json({ error: { message: "Please reduce the amount of data you're asking for", code: 1 } }, 500);

interface Rules {
  /** ad-level asks wider than this many days are «too much» */
  maxDays?: number;
  /** a single day listed here is too much until the page is this small or smaller */
  dayNeedsLimit?: Record<string, number>;
  /** a single day listed here always fails */
  deadDays?: string[];
  /** the account totals cannot be read */
  noTotals?: boolean;
}
function world(r: Rules = {}) {
  const asked: { level: string; since: string; until: string; limit: string | null }[] = [];
  const fetchStub = (async (url: string) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/[^/]+\//, "");
    if (path === "me/adaccounts") return json({ data: [{ id: "act_big", name: "كبير", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }] });
    if (!path.endsWith("/insights")) return json({ data: [] });
    const range = JSON.parse(u.searchParams.get("time_range") ?? "{}") as { since: string; until: string };
    const level = u.searchParams.get("level") ?? "";
    const limit = u.searchParams.get("limit");
    asked.push({ level, since: range.since, until: range.until, limit });
    const days = Math.round((Date.parse(range.until) - Date.parse(range.since)) / 86_400_000) + 1;
    const list: string[] = [];
    for (let i = 0; i < days; i++) list.push(new Date(Date.parse(range.since) + i * 86_400_000).toISOString().slice(0, 10));
    if (level === "account") return r.noTotals ? json({ error: { message: "(#100) bad", code: 100 } }, 400) : json({ data: list.map((d) => ({ date_start: d, spend: "5" })) });
    if (r.maxDays && days > r.maxDays) return tooBig();
    if (days === 1 && r.deadDays?.includes(range.since)) return tooBig();
    const need = r.dayNeedsLimit?.[range.since];
    if (days === 1 && need && Number(limit ?? 200) > need) return tooBig();
    return json({ data: list.map((d) => row(d, "5")) });
  }) as unknown as typeof fetch;
  // the client itself asks a transient answer (Meta's «too much» is one) again a couple of times: the same ask in a row is one ask for the story below
  const once = { get asked() { return asked.filter((a, i) => i === 0 || JSON.stringify(a) !== JSON.stringify(asked[i - 1])); } };
  return { get asked() { return once.asked; }, client: new MetaClient({ token: "t", fetch: fetchStub, sleep: async () => undefined }) };
}
const noWait = { pause: async () => undefined };
const book = () => h.db.setting.rows.find((s: any) => s.key === "meta.coverage")?.value ?? {};

beforeEach(async () => {
  h.settings = {};
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.adAccount.create({ data: { metaId: "act_big", name: "كبير", currency: "USD", timezone: "Asia/Amman", status: "ACTIVE" } });
});

describe("gapsOf", () => {
  it("the runs of days not covered, oldest first; nothing behind it is the whole stretch", () => {
    expect(gapsOf([], "2026-11-01", "2026-11-03")).toEqual([{ from: "2026-11-01", to: "2026-11-03" }]);
    expect(gapsOf([{ from: "2026-11-02", to: "2026-11-03" }], "2026-11-01", "2026-11-05")).toEqual([{ from: "2026-11-01", to: "2026-11-01" }, { from: "2026-11-04", to: "2026-11-05" }]);
    expect(gapsOf([{ from: "2026-11-01", to: "2026-11-05" }], "2026-11-01", "2026-11-05")).toEqual([]);
  });
});

describe("a big account", () => {
  it("the window shrinks for the rest of the account when Meta says too much — it does not start from a week again each time", async () => {
    const w = world({ maxDays: 1 });
    const r = await syncInsights(w.client, "2026-11-01", "2026-11-10", noWait);
    expect(r.failed).toEqual([]);
    const adAsks = w.asked.filter((a) => a.level === "ad");
    // 7 → 3 → 1: two wide asks fail once each, then one day at a time (10 single days)
    expect(adAsks.filter((a) => a.since !== a.until)).toHaveLength(2);
    expect(adAsks.filter((a) => a.since === a.until)).toHaveLength(10);
    expect(Object.keys(h.db.insightDaily.rows.filter((x: any) => x.level === "ad")).length).toBe(10);
  });

  it("one day that is still too much is asked with a smaller page, and the smaller page stays for the days after it", async () => {
    const w = world({ maxDays: 1, dayNeedsLimit: { "2026-11-02": 50 } });
    const r = await syncInsights(w.client, "2026-11-01", "2026-11-03", noWait);
    expect(r.failed).toEqual([]);
    const day2 = w.asked.filter((a) => a.level === "ad" && a.since === "2026-11-02").map((a) => a.limit);
    expect(day2).toEqual(["200", "100", "50"]);
    const day3 = w.asked.filter((a) => a.level === "ad" && a.since === "2026-11-03").map((a) => a.limit);
    expect(day3).toEqual(["50"]);
  });
});

describe("progress is kept", () => {
  it("a day that never answers is named with Meta's sentence and the window; the other days are in and covered", async () => {
    const w = world({ maxDays: 1, deadDays: ["2026-11-02"] });
    const r = await syncInsights(w.client, "2026-11-01", "2026-11-04", noWait);
    expect(r.failed).toHaveLength(1);
    expect(r.failed[0]!.account).toBe("act_big");
    expect(r.failed[0]!.error).toContain("2026-11-02");
    expect(r.failed[0]!.error).toContain("reduce the amount of data");
    expect(book().act_big).toEqual([{ from: "2026-11-01", to: "2026-11-01" }, { from: "2026-11-03", to: "2026-11-04" }]);
    expect(r.dates).toEqual(["2026-11-01", "2026-11-03", "2026-11-04"]);
    // what came in is also written down per account (what `/api/health` shows)
    const out = h.db.setting.rows.find((s: any) => s.key === "meta.reconcile")?.value;
    expect(out.act_big.failed).toContain("2026-11-02");
  });

  it("the next attempt asks only for the days that are missing", async () => {
    const first = world({ maxDays: 1, deadDays: ["2026-11-02"] });
    await syncInsights(first.client, "2026-11-01", "2026-11-04", noWait);
    h.settings["meta.coverage"] = book();
    const second = world();
    const r = await syncInsights(second.client, "2026-11-01", "2026-11-04", { ...noWait, resume: true });
    expect(r.failed).toEqual([]);
    expect(second.asked.filter((a) => a.level === "ad").map((a) => `${a.since}..${a.until}`)).toEqual(["2026-11-02..2026-11-02"]);
    expect(book().act_big).toEqual([{ from: "2026-11-01", to: "2026-11-04" }]);
  });

  it("a window whose Meta total could not be read is not covered (it is asked again), and the error says so", async () => {
    const w = world({ noTotals: true });
    const r = await syncInsights(w.client, "2026-11-01", "2026-11-02", noWait);
    expect(book().act_big).toBeUndefined();
    expect(r.reconcile[0]!.error).toContain("2026-11-01");
  });
});

describe("the error of an attempt stays", () => {
  it("briefStats keeps the list of failed accounts with their sentences and a long error", () => {
    const s = briefStats({ failed: [{ account: "act_1", error: "x".repeat(300) }], error: "y".repeat(500) });
    expect(s).toEqual({ failed: [{ account: "act_1", error: "x".repeat(300) }], error: "y".repeat(400) });
  });
});
