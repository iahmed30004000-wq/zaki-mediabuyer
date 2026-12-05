/**
 * D198 · what the Meta sync does for the numbers to be right: the days it wrote are worked out at once; an ad that spent but that the structure read never listed gets a place from the insight's own names;
 * a campaign with no product takes it from the names under it; an ad account gets its market from what it targets; an account the owner added by hand is read by its id.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { ensureStructureOf, relinkProducts, syncInsights, syncMeta, syncStructure } from "@/jobs/meta-sync";
import { MetaClient } from "@/meta/client";

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
const list = (data: unknown[]) => json({ data });

interface World {
  accounts?: unknown[];
  adsets?: unknown[];
  insights?: unknown[];
  extra?: Record<string, unknown>;
  campaigns?: unknown[];
}
function meta(w: World = {}) {
  const calls: string[] = [];
  const fetchStub = (async (url: string) => {
    const path = new URL(url).pathname.replace(/^\/[^/]+\//, "");
    calls.push(path);
    if (path === "me/adaccounts") return list(w.accounts ?? [{ id: "act_1", name: "حساب", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }]);
    if (w.extra && path in w.extra) return json(w.extra[path]);
    if (path.endsWith("/campaigns")) return list(w.campaigns ?? []);
    if (path.endsWith("/adsets")) return list(w.adsets ?? []);
    if (path.endsWith("/insights")) return list(w.insights ?? []);
    return list([]);
  }) as unknown as typeof fetch;
  return Object.assign(new MetaClient({ token: "t", fetch: fetchStub, sleep: async () => undefined }), { calls });
}
const insight = (over: Record<string, unknown> = {}) => ({ ad_id: "ad1", ad_name: "إعلان طنين 1", adset_id: "as1", adset_name: "جمهور عام", campaign_id: "c1", campaign_name: "حملة قطرة الطنين", date_start: "2026-12-03", date_stop: "2026-12-03", spend: "12.5", impressions: "100", inline_link_clicks: "3", ...over });

beforeEach(() => {
  h.settings = {};
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.db.productEconomics.rows.push({ productCode: "TIN01", name: "قطرة طنين الأذن" });
  h.db.productAlias.rows.push({ productCode: "TIN01", alias: "طنين" });
});

describe("the days a pull wrote are worked out at once", () => {
  it("syncInsights hands back the dates it wrote", async () => {
    await syncStructure(meta());
    const r = await syncInsights(meta({ insights: [insight(), insight({ date_start: "2026-12-04", ad_id: "ad1" }), insight({ date_start: "2026-12-04", ad_id: "ad2" })] }), "2026-12-03", "2026-12-04");
    expect(r.failed).toEqual([]);
    expect(r.dates).toEqual(["2026-12-03", "2026-12-04"]);
  });
});

describe("syncMeta with a token", () => {
  beforeEach(() => {
    process.env.META_SYSTEM_USER_TOKEN = "t";
  });
  it("calls computeTruthDays for the days written (the final pull and a backfill no longer leave them at the old truth)", async () => {
    const calls: [string, string][] = [];
    const world = { insights: [insight({ date_start: "2026-11-28" }), insight({ date_start: "2026-12-02" })] };
    const fetchStub = (async (url: string) => {
      const path = new URL(url).pathname.replace(/^\/[^/]+\//, "");
      if (path === "me/adaccounts") return list([{ id: "act_1", name: "حساب", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }]);
      if (path.endsWith("/insights")) return list(world.insights);
      return list([]);
    }) as unknown as typeof fetch;
    const r = (await syncMeta({ since: "2026-11-28", until: "2026-12-02", fetch: fetchStub, truth: async (a, b) => (calls.push([a.toISOString().slice(0, 10), b.toISOString().slice(0, 10)]), { truthRows: 7 }) })) as { truth?: unknown; rows: number };
    expect(calls).toEqual([["2026-11-28", "2026-12-02"]]);
    expect(r.rows).toBe(2);
    expect(r.truth).toEqual({ truthRows: 7, days: 2 });
  });

  it("a truth that fails is named in the result and does not undo the pull", async () => {
    const fetchStub = (async (url: string) => {
      const path = new URL(url).pathname.replace(/^\/[^/]+\//, "");
      if (path === "me/adaccounts") return list([{ id: "act_1", name: "حساب", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }]);
      if (path.endsWith("/insights")) return list([insight()]);
      return list([]);
    }) as unknown as typeof fetch;
    const r = (await syncMeta({ since: "2026-12-03", until: "2026-12-03", fetch: fetchStub, truth: async () => Promise.reject(new Error("boom")) })) as { truth?: unknown; rows: number };
    expect(r.rows).toBe(1);
    expect(r.truth).toEqual({ error: "boom" });
    // D202: the account's own total of the day is kept beside the ad rows (as evidence); the ad rows are what the numbers add up
    expect(h.db.insightDaily.rows.filter((r: any) => r.level === "ad")).toHaveLength(1);
  });

  it("no day written → nothing to work out", async () => {
    const calls: unknown[] = [];
    const r = (await syncMeta({ since: "2026-12-03", until: "2026-12-03", fetch: (async () => list([])) as unknown as typeof fetch, truth: async (...a) => (calls.push(a), { truthRows: 0 }) })) as { truth?: unknown };
    expect(calls).toEqual([]);
    expect(r.truth).toBeUndefined();
  });
});

describe("an ad the structure never listed", () => {
  it("is written from the insight's own names, with its product found through the aliases, and an existing row is never touched", async () => {
    await syncStructure(meta());
    const made = await ensureStructureOf("act_1", [insight()]);
    expect(made).toEqual({ campaigns: 1, adsets: 1, ads: 1 });
    expect(h.db.campaign.rows[0]).toMatchObject({ metaId: "c1", name: "حملة قطرة الطنين", productCode: "TIN01", productVia: "alias", namingOk: false, status: "ARCHIVED" });
    expect(h.db.adSet.rows[0]).toMatchObject({ metaId: "as1", name: "جمهور عام" });
    expect(h.db.ad.rows[0]).toMatchObject({ metaId: "ad1", name: "إعلان طنين 1" });
    // again: it exists now, nothing new
    expect(await ensureStructureOf("act_1", [insight()])).toEqual({ campaigns: 0, adsets: 0, ads: 0 });
  });

  it("the product can come from the ad set's or the ad's name when the campaign's says none", async () => {
    await syncStructure(meta());
    await ensureStructureOf("act_1", [insight({ campaign_name: "حملة 12", ad_name: "فيديو طنين" })]);
    expect(h.db.campaign.rows[0]).toMatchObject({ productCode: "TIN01", productVia: "alias" });
  });

  it("a name that says nothing leaves the campaign without a product (it is listed by name on the numbers' screen, not guessed)", async () => {
    await syncStructure(meta());
    await ensureStructureOf("act_1", [insight({ campaign_name: "حملة 12", adset_name: "جمهور", ad_name: "فيديو" })]);
    expect(h.db.campaign.rows[0]).toMatchObject({ productCode: null, productVia: "none" });
  });

  it("the pull writes it before the numbers (syncInsights)", async () => {
    await syncStructure(meta());
    await syncInsights(meta({ insights: [insight()] }), "2026-12-03", "2026-12-03");
    expect(h.db.ad.rows.map((a: any) => a.metaId)).toEqual(["ad1"]);
    // D202: the account's own total of the day is kept beside the ad rows (as evidence); the ad rows are what the numbers add up
    expect(h.db.insightDaily.rows.filter((r: any) => r.level === "ad")).toHaveLength(1);
  });
});

describe("relinkProducts", () => {
  it("a campaign with no product takes it from the names of its ad sets and ads; one that has a product is left alone", async () => {
    await syncStructure(meta());
    const acc = h.db.adAccount.rows[0];
    const open = await h.db.campaign.create({ data: { metaId: "c9", accountId: acc.id, name: "حملة 9", status: "ACTIVE", productCode: null } });
    const set = await h.db.adSet.create({ data: { metaId: "s9", campaignId: open.id, name: "مجموعة", status: "ACTIVE" } });
    await h.db.ad.create({ data: { metaId: "a9", adSetId: set.id, name: "إعلان طنين", status: "ACTIVE" } });
    const owned = await h.db.campaign.create({ data: { metaId: "c8", accountId: acc.id, name: "حملة طنين", status: "ACTIVE", productCode: "TRF01", productVia: "name" } });
    expect(await relinkProducts()).toEqual({ linked: 1, viaFamily: 0, unresolved: [] });
    expect(h.db.campaign.rows.find((c: any) => c.id === open.id)).toMatchObject({ productCode: "TIN01", productVia: "alias" });
    expect(h.db.campaign.rows.find((c: any) => c.id === owned.id)).toMatchObject({ productCode: "TRF01" });
  });
});

describe("the market of an ad account", () => {
  const act = [{ id: "act_1", name: "حساب", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 }];
  const set = (id: string, countries: string[]) => ({ id, name: id, campaign_id: "c1", effective_status: "ACTIVE", targeting: { geo_locations: { countries } } });
  it("an account whose ad sets all target Syria becomes SY", async () => {
    await syncStructure(meta({ accounts: act, campaigns: [{ id: "c1", name: "حملة", effective_status: "ACTIVE" }], adsets: [set("s1", ["SY"]), set("s2", ["SY"]), set("s3", ["JO"])] }));
    expect(h.db.adAccount.rows[0].market).toBe("SY");
  });
  it("one the owner set is never rewritten", async () => {
    await syncStructure(meta({ accounts: act }));
    h.db.adAccount.rows[0].market = "JO";
    await syncStructure(meta({ accounts: act, campaigns: [{ id: "c1", name: "حملة", effective_status: "ACTIVE" }], adsets: [set("s1", ["SY"]), set("s2", ["SY"])] }));
    expect(h.db.adAccount.rows[0].market).toBe("JO");
  });
  it("a mixed account stays without a market", async () => {
    await syncStructure(meta({ accounts: act, campaigns: [{ id: "c1", name: "حملة", effective_status: "ACTIVE" }], adsets: [set("s1", ["SY"]), set("s2", ["JO"])] }));
    expect(h.db.adAccount.rows[0].market ?? null).toBeNull();
  });
});

describe("an account the owner added by hand", () => {
  it("is read by its id and pulled with the others; one that cannot be read is named and the rest go on", async () => {
    h.settings["meta.extra_accounts"] = ["act_7", "act_8"];
    const client = meta({ extra: { act_7: { id: "act_7", name: "كيوان 7", currency: "USD", timezone_name: "Asia/Amman", account_status: 1 } } });
    // act_8 answers an object with no id: a read that gave nothing usable is named, not written
    const r = await syncStructure(client);
    expect(client.calls).toContain("act_7");
    expect(h.db.adAccount.rows.map((a: any) => a.metaId).sort()).toEqual(["act_1", "act_7"]);
    expect(r.failed).toEqual([{ account: "act_8", step: "structure", error: "Meta ما رجّع هالحساب" }]);
  });
  it("an id the listing already has is not read twice", async () => {
    h.settings["meta.extra_accounts"] = ["act_1"];
    const client = meta();
    await syncStructure(client);
    expect(client.calls.filter((c) => c === "act_1")).toHaveLength(0);
  });
});
