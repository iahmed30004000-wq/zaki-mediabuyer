/**
 * D202 · the 62-day rebuild, in order and complete: Meta is asked a week at a time (a week Meta says is too big is split, never dropped), every account's day is compared with Meta's own total
 * (`level=account`), what the ad rows do not explain is kept as a residual row, the days really pulled are remembered per account, an account that could not be pulled fails the task,
 * and a «كنا» that stands on incomplete days is «ناقص», not a percent.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addRange, gapDaysText, readCoverage, uncoveredDays } from "@/core/coverage";
import { wasNow, wasGapText } from "@/core/compare";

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
const row = (day: string, spend: string, ad = "ad1") => ({ ad_id: ad, ad_name: "إعلان", adset_id: "as1", adset_name: "جمهور", campaign_id: "c1", campaign_name: "حملة", date_start: day, date_stop: day, spend, impressions: "100", inline_link_clicks: "3" });

/** act_1: the ad rows of two days plus an ad Meta did not list on 12-02; a week wider than 3 days is «too much» for Meta */
function world(opts: { accounts?: string[]; tooBigOver?: number; failAccount?: string } = {}) {
  const asked: string[] = [];
  const fetchStub = (async (url: string) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/[^/]+\//, "");
    if (path === "me/adaccounts") return json({ data: (opts.accounts ?? ["act_1"]).map((id) => ({ id, name: id, currency: "USD", timezone_name: "Asia/Amman", account_status: 1 })) });
    if (!path.endsWith("/insights")) return json({ data: [] });
    const act = path.split("/")[0]!;
    if (act === opts.failAccount) return json({ error: { message: "(#200) Permission denied", code: 200 } }, 400);
    const range = JSON.parse(u.searchParams.get("time_range") ?? "{}") as { since: string; until: string };
    const level = u.searchParams.get("level");
    asked.push(`${act}:${level}:${range.since}..${range.until}`);
    const days = Math.round((Date.parse(range.until) - Date.parse(range.since)) / 86_400_000) + 1;
    if (level === "account") return json({ data: [{ date_start: "2026-12-01", spend: "10" }, { date_start: "2026-12-02", spend: "30" }] });
    if (opts.tooBigOver && days > opts.tooBigOver) return json({ error: { message: "Please reduce the amount of data you're asking for", code: 1 } }, 500);
    const data = [row("2026-12-01", "10"), row("2026-12-02", "20", "ad2")].filter((r) => r.date_start >= range.since && r.date_start <= range.until);
    return json({ data });
  }) as unknown as typeof fetch;
  return { asked, client: new MetaClient({ token: "t", fetch: fetchStub, sleep: async () => undefined }) };
}
const noWait = { pause: async () => undefined };

async function accountsIn(ids: string[]) {
  for (const id of ids) await h.db.adAccount.create({ data: { metaId: id, name: id, currency: "USD", timezone: "Asia/Amman", status: "ACTIVE" } });
}

beforeEach(() => {
  h.settings = {};
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

describe("coverage of pulled days", () => {
  it("merges ranges that overlap or touch, keeps the gap between, and drops what is older than the keep line", () => {
    let c = addRange({}, "act_1", "2026-11-01", "2026-11-07");
    c = addRange(c, "act_1", "2026-11-08", "2026-11-10");
    c = addRange(c, "act_1", "2026-11-20", "2026-11-22");
    expect(c.act_1).toEqual([{ from: "2026-11-01", to: "2026-11-10" }, { from: "2026-11-20", to: "2026-11-22" }]);
    expect(addRange(c, "act_1", "2026-11-05", "2026-11-25").act_1).toEqual([{ from: "2026-11-01", to: "2026-11-25" }]);
    expect(addRange(c, "act_1", "2026-11-25", "2026-11-26", "2026-11-09").act_1).toEqual([{ from: "2026-11-09", to: "2026-11-10" }, { from: "2026-11-20", to: "2026-11-22" }, { from: "2026-11-25", to: "2026-11-26" }]);
  });
  it("a day is incomplete when ANY required account was not pulled for it; no required account: nothing is missing", () => {
    const c = addRange(addRange({}, "a", "2026-11-01", "2026-11-30"), "b", "2026-11-10", "2026-11-30");
    expect(uncoveredDays(c, ["a", "b"], "2026-11-08", "2026-11-11")).toEqual(["2026-11-08", "2026-11-09"]);
    expect(uncoveredDays(c, [], "2026-11-08", "2026-11-11")).toEqual([]);
    expect(uncoveredDays(c, ["a", "c"], "2026-11-08", "2026-11-09")).toEqual(["2026-11-08", "2026-11-09"]);
  });
  it("a damaged book reads as empty; the days are written as day/month", () => {
    expect(readCoverage("x")).toEqual({});
    expect(readCoverage({ a: [{ from: "2026-11-01", to: "2026-11-02" }, 5], b: "no" })).toEqual({ a: [{ from: "2026-11-01", to: "2026-11-02" }] });
    expect(gapDaysText(["2026-11-21", "2026-11-22"])).toBe("21/11، 22/11");
  });
});

describe("the pull, a week at a time and checked against Meta's own total", () => {
  it("a week Meta says is too big is split until it answers; every day comes in; nothing failed", async () => {
    await accountsIn(["act_1"]);
    const { client, asked } = world({ tooBigOver: 3 });
    const r = await syncInsights(client, "2026-12-01", "2026-12-07", noWait);
    expect(r.failed).toEqual([]);
    expect(asked.filter((a) => a.includes(":ad:")).length).toBeGreaterThan(1);
    expect(h.db.insightDaily.rows.filter((x: any) => x.level === "ad" && !x.objectId.startsWith("residual:")).map((x: any) => x.objectId).sort()).toEqual(["ad1", "ad2"]);
  });
  it("the ad rows are compared with level=account: what no ad explains is ONE residual row for that day; a day explained fully has none", async () => {
    await accountsIn(["act_1"]);
    const { client } = world();
    const r = await syncInsights(client, "2026-12-01", "2026-12-02", noWait);
    const res = h.db.insightDaily.rows.filter((x: any) => x.objectId === "residual:act_1");
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ level: "ad", spend: "10" });
    expect(h.db.insightDaily.rows.filter((x: any) => x.level === "account").map((x: any) => x.spend).sort()).toEqual(["10", "30"]);
    expect(r.reconcile[0]).toMatchObject({ account: "act_1", meta: 40, adRows: 30, residual: 10 });
  });
  it("an account Meta refuses is named, the others still come in, and only the pulled account is in the coverage book", async () => {
    await accountsIn(["act_bad", "act_1"]);
    const { client } = world({ accounts: ["act_bad", "act_1"], failAccount: "act_bad" });
    const r = await syncInsights(client, "2026-12-01", "2026-12-02", noWait);
    expect(r.failed.map((f) => f.account)).toEqual(["act_bad"]);
    const book = h.db.setting.rows.find((s: any) => s.key === "meta.coverage")?.value ?? {};
    expect(Object.keys(book)).toEqual(["act_1"]);
    expect(book.act_1).toEqual([{ from: "2026-12-01", to: "2026-12-02" }]);
  });
});

describe("«كنا» on incomplete days is «ناقص»", () => {
  const set = (spend: number | null, orders: number | null) => ({ spend, ordersIn: orders, costPerOrder: spend !== null && orders ? spend / orders : null }) as never;
  const facts = { now: "2026-12-05T00:00:00Z", metaLinked: true, omsLinked: true, omsLastPullAt: "2026-12-05T00:00:00Z" } as never;
  it("a spend that grew against half-pulled days shows no percent and says which days", () => {
    const t = wasNow("spend", set(642.2 * 7, 50), set(37.6 * 7, 50), [], { ...(facts as object), prevSpendGap: ["2026-11-21", "2026-11-22"] } as never, { days: 7, toDay: "2026-11-27" });
    expect(t.now).toBeCloseTo(642.2, 1);
    expect(t.was).toBeNull();
    expect(t.delta).toBeNull();
    expect(t.words).toBeNull();
    expect(t.wasMissing).toBe(wasGapText(["2026-11-21", "2026-11-22"]));
    expect(t.wasMissing).toContain("21/11");
  });
  it("the orders do not depend on the spend: «كنا» stays; and with complete days nothing changes", () => {
    const g = { ...(facts as object), prevSpendGap: ["2026-11-21"] } as never;
    expect(wasNow("orders", set(100, 70), set(100, 35), [], g, { days: 7, toDay: "2026-11-27" })).toMatchObject({ was: 5, wasMissing: null });
    const t = wasNow("spend", set(700, 70), set(350, 35), [], facts, { days: 7, toDay: "2026-11-27" });
    expect(t).toMatchObject({ was: 50, wasMissing: null });
    expect(t.words).toBe("زاد 100%");
  });
});
