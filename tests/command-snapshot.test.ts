/**
 * THE COMMAND DOOR — GET /api/v1/command/snapshot (v1). Pure folds, the contract shape, the token (scope `command.read`, stored hashed, issued and stopped by the
 * owner), the refusals, and the proof that no token and no customer field can travel. The database is a stand-in that holds rows WITH customer and token
 * columns on purpose: the answer must still be clean.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FORBIDDEN_KEYS, MAX_RANGE_DAYS, assertSafe, buildAdsDaily, buildRounds, buildVideoBank, channelOfObjective, channelOfOrder, parseRange, scrubText, type InsightFact, type OrderFact } from "@/core/command-snapshot";

const h = vi.hoisted(() => ({
  db: null as unknown as Record<string, any>,
  selects: [] as { table: string; select: Record<string, unknown> | undefined }[],
  audits: [] as { action: string; change: unknown }[],
  caller: { id: "owner1", demo: false } as { id: string; demo: boolean },
}));

vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const clock = () => new Date("2026-12-01T00:00:00Z");
  // the tables the loader reads: they hold the customer and token columns a real row holds
  const table = (name: string, rows: Record<string, unknown>[]) => {
    const t = makeTable(() => ({}), [], clock);
    (t as unknown as { rows: unknown[] }).rows.push(...structuredClone(rows));
    const find = t.findMany.bind(t);
    t.findMany = async (a?: any) => {
      h.selects.push({ table: name, select: a?.select });
      return find(a);
    };
    return t;
  };
  h.db = Object.assign(base, {
    insightDaily: table("insightDaily", []),
    productDay: table("productDay", []),
    videoBankItem: table("videoBankItem", []),
    ad: table("ad", []),
    attributedOrder: table("attributedOrder", []),
    approval: Object.assign(base.approval, { count: async (a: any) => (a?.where?.status === "pending" ? (base.approval as any).rows.filter((r: any) => r.status === "pending" && (!r.expiresAt || r.expiresAt > new Date())).length : 0) }),
    apiToken: Object.assign(base.apiToken, {
      count: async (a: any) => (base.apiToken as any).rows.filter((r: any) => !r.revokedAt && r.scopes.includes("command.read")).length,
      // like Prisma, only the selected columns come back
      findMany: async (a: any) => (base.apiToken as any).rows.filter((r: any) => r.scopes.includes("command.read")).map((r: any) => Object.fromEntries(Object.keys(a.select).map((k) => [k, r[k]]))),
    }),
  });
  return { db: h.db };
});
vi.mock("@/server/money", () => ({
  // 1 JOD = 0.709 USD-per-JOD in the real table: here a row in JOD converts, a row in EGP has no rate
  spendConverter: async () => ({ usd: (r: { spend: unknown; currency?: string | null }) => (r.currency === "EGP" ? { usd: null, missing: "EGP" } : { usd: { toString: () => String(r.spend) }, missing: null }) }),
}));
vi.mock("@/server/audit", async (orig) => {
  const real = await orig<typeof import("@/server/audit")>();
  return { ...real, audit: async (_a: unknown, action: string, _t: unknown, change: unknown) => void h.audits.push({ action, change }) };
});
vi.mock("@/server/auth", async (orig) => {
  const real = await orig<typeof import("@/server/auth")>();
  return { ...real, requireCapability: async () => h.caller };
});
vi.mock("@/server/env", () => ({ appOrigin: () => "https://mb.test" }));

import { hashToken, requireToken } from "@/server/api-token";
import { GET as snapshotGET } from "@/app/api/v1/command/snapshot/route";
import { GET as tokensGET, POST as tokensPOST } from "@/app/api/command/tokens/route";
import { DELETE as tokenDELETE } from "@/app/api/command/tokens/[id]/route";
import { POST as mcpPOST } from "@/app/mcp/route";

const URL_ = "https://mb.test/api/v1/command/snapshot";
const call = (token: string | null, qs = "from=2026-12-01&to=2026-12-03") => snapshotGET(new Request(`${URL_}?${qs}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }));
const mint = async (scopes: string[], extra: Record<string, unknown> = {}) => {
  const plain = `mbc_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  await h.db.apiToken.create({ data: { name: "t", scopes, tokenHash: hashToken(plain), prefix: plain.slice(0, 10), ...extra } });
  return plain;
};
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const reset = () => {
  for (const t of ["apiToken", "insightDaily", "productDay", "videoBankItem", "ad", "attributedOrder", "approval", "workflow", "workflowRun"]) (h.db[t].rows as unknown[]).length = 0;
  h.selects.length = 0;
  h.audits.length = 0;
  h.caller = { id: "owner1", demo: false };
};

// ───────────────────────────── pure ─────────────────────────────

describe("the range", () => {
  it("takes two real days, both ends included", () => {
    const r = parseRange("2026-12-01", "2026-12-03");
    expect(r).toMatchObject({ from: "2026-12-01", to: "2026-12-03" });
    if (typeof r === "string") throw new Error(r);
    expect(r.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });
  it("refuses a missing, malformed, impossible, reversed or too long range", () => {
    for (const [a, b] of [[null, "2026-12-03"], ["2026-12-01", null], ["12/01/2026", "2026-12-03"], ["2026-02-31", "2026-03-01"], ["2026-12-05", "2026-12-01"], ["2026-01-01", "2026-12-31"]] as const) expect(typeof parseRange(a, b)).toBe("string");
    expect(typeof parseRange("2026-01-01", "2026-04-03")).toBe("string"); // 92 days is the cap, 93 is over
    expect(typeof parseRange("2026-01-01", "2026-04-02")).toBe("object");
    expect(MAX_RANGE_DAYS).toBe(92);
  });
});

const ins = (o: Partial<InsightFact> = {}): InsightFact => ({ date: "2026-12-01", country: "JO", product: "TRF01", objective: "WEB", page: "SP", usd: "10.00", purchases: 2, ...o });
const ord = (o: Partial<OrderFact> = {}): OrderFact => ({ date: "2026-12-01", country: "JO", product: "TRF01", channel: "website", page: "SP", delivered: false, ...o });

describe("ads_daily", () => {
  it("puts an ad's spend and the OMS orders of the same cell on one row", () => {
    const rows = buildAdsDaily([ins(), ins({ usd: "5.50", purchases: 1 })], [ord({ delivered: true }), ord(), ord({ channel: "whatsapp" })], []);
    expect(rows).toEqual([
      { date: "2026-12-01", country: "JO", product: "TRF01", channel: "messaging", page: "SP", spend: null, pixel_purchases: null, oms_orders: 1, delivered: 0 },
      { date: "2026-12-01", country: "JO", product: "TRF01", channel: "website", page: "SP", spend: { amount: "15.50", currency: "USD" }, pixel_purchases: 3, oms_orders: 2, delivered: 1 },
    ]);
  });
  it("sums decimals exactly", () => {
    const [r] = buildAdsDaily([ins({ usd: "0.10" }), ins({ usd: "0.20" })], [], []);
    expect(r!.spend).toEqual({ amount: "0.30", currency: "USD" });
  });
  it("a spend with no exchange rate makes the whole cell's spend null — never a partial sum", () => {
    const [r] = buildAdsDaily([ins({ usd: "10.00" }), ins({ usd: null })], [], []);
    expect(r!.spend).toBeNull();
    expect(r!.pixel_purchases).toBe(4); // what exists is still said
  });
  it("orders with no ad behind them have no spend and no pixel number: null, not 0", () => {
    const [r] = buildAdsDaily([], [ord({ page: null })], []);
    expect(r).toMatchObject({ page: null, spend: null, pixel_purchases: null, oms_orders: 1, delivered: 0 });
  });
  it("a pushed product-day fills only a (day, product) that has no ad-level row, so nothing is counted twice", () => {
    const day = { date: "2026-12-01", country: "JO", product: "TRF01", usd: "99.00", pixelPurchases: 9, ordersIn: 9, delivered: 9 };
    expect(buildAdsDaily([ins()], [], [day])).toHaveLength(1);
    expect(buildAdsDaily([ins()], [], [day])[0]!.spend).toEqual({ amount: "10.00", currency: "USD" });
    const solo = buildAdsDaily([], [], [{ ...day, product: "ZZZ01", usd: null, pixelPurchases: null }]);
    expect(solo).toEqual([{ date: "2026-12-01", country: "JO", product: "ZZZ01", channel: null, page: null, spend: null, pixel_purchases: null, oms_orders: 9, delivered: 9 }]);
  });
  it("names two channels only, and a campaign with another objective has none", () => {
    expect([channelOfObjective("WEB"), channelOfObjective("MSG"), channelOfObjective("RET"), channelOfObjective(null)]).toEqual(["website", "messaging", null, null]);
    expect([channelOfOrder("website"), channelOfOrder("whatsapp"), channelOfOrder("messenger"), channelOfOrder("x")]).toEqual(["website", "messaging", "messaging", null]);
  });
  it("is sorted by day, then country, product, channel and page (nulls last)", () => {
    const rows = buildAdsDaily([ins({ date: "2026-12-02" }), ins({ country: null }), ins({ country: "JO" })], [], []);
    expect(rows.map((r) => [r.date, r.country])).toEqual([["2026-12-01", "JO"], ["2026-12-01", null], ["2026-12-02", "JO"]]);
  });
});

describe("rounds, video_bank", () => {
  it("a round keeps its instant and its words, in time order, and never invents actions", () => {
    const r = buildRounds([{ startedAt: new Date("2026-12-02T08:00:00Z"), summary: "وقّفنا إعلانين" }, { startedAt: new Date("2026-12-01T08:00:00Z"), summary: null }]);
    expect(r).toEqual([{ at: "2026-12-01T08:00:00.000Z", summary_ar: null, actions: [] }, { at: "2026-12-02T08:00:00.000Z", summary_ar: "وقّفنا إعلانين", actions: [] }]);
  });
  it("a summary that carries a phone, an e-mail or a secret is dropped whole, not cleaned and sent", () => {
    for (const bad of ["كلّمنا 0944123456 اليوم", "sara@example.com طلبت", "رمز EAAB" + "x".repeat(30), "الطلب +962 79 123 4567", "ثبّت ٠٩٤٤١٢٣٤٥٦"]) expect(scrubText(bad)).toBeNull();
    expect(scrubText("  ملخّص عادي  ")).toBe("ملخّص عادي");
    expect(scrubText("")).toBeNull();
  });
  it("counts the bank per product: dropped is out, «ready» is ready for a test", () => {
    expect(buildVideoBank([{ productCode: "B", status: "ready" }, { productCode: "A", status: "bank" }, { productCode: "A", status: "ready" }, { productCode: "A", status: "dropped" }, { productCode: "A", status: "uploaded" }])).toEqual([
      { product: "A", count: 3, ready_for_test: 1 },
      { product: "B", count: 1, ready_for_test: 1 },
    ]);
  });
});

describe("the net under the answer", () => {
  it("passes the clean shape", () => expect(() => assertSafe({ system: "mediabuyer", data: { ads_daily: [{ date: "2026-12-01", spend: { amount: "10.00", currency: "USD" } }], generated_at: "2026-12-04T09:12:34.567Z" } })).not.toThrow());
  it("refuses a forbidden key at any depth, in any letter case", () => {
    for (const k of FORBIDDEN_KEYS) expect(() => assertSafe({ data: { rows: [{ [k]: "x" }] } }), k).toThrow(/forbidden key/);
    expect(() => assertSafe({ a: { Phone: "1" } })).toThrow();
  });
  it("refuses a string that looks like a token, a phone or an e-mail", () => {
    for (const s of ["EAA" + "a".repeat(30), "Bearer " + "a".repeat(30), "mbm_" + "a".repeat(10) + " 0944123456", "x@y.com", "a".repeat(40).replace(/a/g, "f")]) expect(() => assertSafe({ v: s }), s).toThrow();
  });
});

// ───────────────────────────── the door ─────────────────────────────

describe("who may call", () => {
  beforeEach(reset);
  it("no token → 401, a wrong one → 401, a stopped one → 401", async () => {
    expect((await call(null)).status).toBe(401);
    expect((await call("mbc_nope")).status).toBe(401);
    const t = await mint(["command.read"]);
    await h.db.apiToken.updateMany({ where: {}, data: { revokedAt: new Date() } });
    const r = await call(t);
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ code: "unauthorized" });
  });
  it("every token of another door is refused (403): mcp · mcp:read · handoff · studio vp:read", async () => {
    for (const scopes of [["mcp"], ["mcp:read", "mcp:push"], ["handoff"], ["vp:read"], ["vp:launch"]]) expect((await call(await mint(scopes))).status, scopes.join()).toBe(403);
  });
  it("an expired one → 401", async () => {
    const t = await mint(["command.read"], { expiresAt: new Date(Date.now() - 1000) });
    expect((await call(t)).status).toBe(401);
  });
  it("and a command token opens NO other door", async () => {
    const t = await mint(["command.read"]);
    const req = (u: string) => new Request(u, { headers: { authorization: `Bearer ${t}` } });
    for (const scope of ["mcp", "handoff", "videos", "vp:read", "vp:launch"] as const) await expect(requireToken(req("https://mb.test/x"), scope), scope).rejects.toMatchObject({ status: 403 });
    const rpc = await mcpPOST(new Request("https://mb.test/mcp", { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }));
    expect(rpc.status).toBe(403);
  });
  it("a bad range → 400 with code invalid_range", async () => {
    const t = await mint(["command.read"]);
    for (const qs of ["", "from=2026-12-01", "from=x&to=y", "from=2026-12-05&to=2026-12-01"]) {
      const r = await call(t, qs);
      expect(r.status, qs).toBe(400);
      expect(await r.json()).toMatchObject({ code: "invalid_range" });
    }
  });
});

describe("the answer", () => {
  beforeEach(reset);

  const seed = async () => {
    // the structure: one WEB campaign of JO / TRF01 on page SP, one ad
    h.db.ad.rows.push({ metaId: "ad1", adSet: { metaId: "as1", pageCode: "SP", campaign: { productCode: "TRF01", parsedMarket: null, marketConfirmed: "JO", parsedObjective: "WEB", account: { market: "SY" } } }, name: "CR00147_H07_HER_LP1", accessToken: "EAA" + "q".repeat(40) });
    h.db.insightDaily.rows.push(
      { objectId: "ad1", level: "ad", date: D("2026-12-01"), spend: "12.50", currency: "USD", source: "mcp", purchases: 3 },
      { objectId: "ad1", level: "ad", date: D("2026-12-09"), spend: "99.00", currency: "USD", source: "mcp", purchases: 9 }, // out of range
    );
    h.db.attributedOrder.rows.push(
      // customer and parcel columns that must never travel
      { createdAtOms: new Date("2026-12-01T10:00:00Z"), market: "JO", productCode: "TRF01", channel: "website", adId: "ad1", adSetId: "as1", status: "delivered", isFake: false, customerName: "سارة الخطيب", phone: "0791234567", address: "شارع الجامعة 5", city: "عمّان", region: "العبدلي", barcode: "BC-777", lpUrl: "https://shop.example/p?ad_id=1&phone=0791234567", adName: "x" },
      { createdAtOms: new Date("2026-12-01T11:00:00Z"), market: "JO", productCode: "TRF01", channel: "website", adId: "ad1", adSetId: "as1", status: "new", isFake: false },
      { createdAtOms: new Date("2026-12-01T11:00:00Z"), market: "JO", productCode: "TRF01", channel: "website", adId: "ad1", adSetId: "as1", status: "delivered", isFake: true },
    );
    h.db.videoBankItem.rows.push({ productCode: "TRF01", status: "ready", job: "J1", vName: "V1", driveFileId: "DRIVE-SECRET-1" }, { productCode: "TRF01", status: "testing", job: "J1", vName: "V2" });
    await h.db.workflow.create({ data: { key: "night-round", name: "الجولة", graph: { nodes: [], edges: [] }, domain: "ads" } });
    await h.db.workflow.create({ data: { key: "ops-x", name: "x", graph: { nodes: [], edges: [] }, domain: "ops" } });
    const [w1, w2] = h.db.workflow.rows;
    await h.db.workflowRun.create({ data: { workflowId: w1.id, ref: "r1", status: "ok", startedAt: new Date("2026-12-02T20:00:00Z"), summary: "وقّفنا إعلان خاسر وخفّضنا ميزانية" } });
    await h.db.workflowRun.create({ data: { workflowId: w1.id, ref: "r2", status: "ok", startedAt: new Date("2026-12-03T20:00:00Z"), summary: "اتصلنا بالزبونة 0791234567", report: "تقرير فيه اسم الزبونة" } });
    await h.db.workflowRun.create({ data: { workflowId: w1.id, ref: "r3", status: "running", startedAt: new Date("2026-12-03T21:00:00Z"), summary: "عم يشتغل" } });
    await h.db.workflowRun.create({ data: { workflowId: w2.id, ref: "r4", status: "ok", startedAt: new Date("2026-12-02T20:00:00Z"), summary: "مهمة تشغيل مش إعلانات" } });
    await h.db.approval.create({ data: { title: "زيادة ميزانية لسارة", why: "x", status: "pending" } });
    await h.db.approval.create({ data: { title: "قديم", why: "x", status: "pending", expiresAt: new Date(Date.now() - 1000) } });
    await h.db.approval.create({ data: { title: "خلص", why: "x", status: "approved" } });
  };
  // a stand-in for `workflowRun.findMany` that understands the relation filter the loader uses (`workflow: { domain }`)
  beforeEach(() => {
    const t = h.db.workflowRun;
    t.findMany = async (a: any) => {
      h.selects.push({ table: "workflowRun", select: a?.select });
      const domainOf = new Map(h.db.workflow.rows.map((w: any) => [w.id, w.domain]));
      return t.rows.filter((r: any) => domainOf.get(r.workflowId) === a.where.workflow.domain && a.where.status.in.includes(r.status) && r.startedAt >= a.where.startedAt.gte && r.startedAt < a.where.startedAt.lt).map((r: any) => ({ startedAt: r.startedAt, summary: r.summary }));
    };
  });

  it("has exactly the shape of the contract", async () => {
    await seed();
    const r = await call(await mint(["command.read"]));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = await r.json();
    expect(Object.keys(body)).toEqual(["system", "version", "generated_at", "range", "data"]);
    expect(body).toMatchObject({ system: "mediabuyer", version: "v1", range: { from: "2026-12-01", to: "2026-12-03" } });
    expect(new Date(body.generated_at).toISOString()).toBe(body.generated_at);
    expect(Object.keys(body.data)).toEqual(["ads_daily", "rounds", "video_bank", "pending_approvals"]);
    expect(Object.keys(body.data.ads_daily[0]).sort()).toEqual(["channel", "country", "date", "delivered", "oms_orders", "page", "pixel_purchases", "product", "spend"]);
    expect(Object.keys(body.data.rounds[0])).toEqual(["at", "summary_ar", "actions"]);
    expect(Object.keys(body.data.video_bank[0])).toEqual(["product", "count", "ready_for_test"]);
    expect(Number.isInteger(body.data.pending_approvals)).toBe(true);
  });

  it("returns what the site stores, and null where it has nothing", async () => {
    await seed();
    const body = await (await call(await mint(["command.read"]))).json();
    expect(body.data.ads_daily).toEqual([{ date: "2026-12-01", country: "JO", product: "TRF01", channel: "website", page: "SP", spend: { amount: "12.50", currency: "USD" }, pixel_purchases: 3, oms_orders: 2, delivered: 1 }]);
    // the ops job is not a round; a running one is not finished; the phone-carrying summary is dropped; actions stay empty
    expect(body.data.rounds).toEqual([
      { at: "2026-12-02T20:00:00.000Z", summary_ar: "وقّفنا إعلان خاسر وخفّضنا ميزانية", actions: [] },
      { at: "2026-12-03T20:00:00.000Z", summary_ar: null, actions: [] },
    ]);
    expect(body.data.video_bank).toEqual([{ product: "TRF01", count: 2, ready_for_test: 1 }]);
    expect(body.data.pending_approvals).toBe(1);
  });

  it("an empty site answers 200 with empty lists and a zero — and a day with no spend source is null, not 0", async () => {
    const body = await (await call(await mint(["command.read"]))).json();
    expect(body.data).toEqual({ ads_daily: [], rounds: [], video_bank: [], pending_approvals: 0 });
    h.db.attributedOrder.rows.push({ createdAtOms: new Date("2026-12-01T10:00:00Z"), market: "JO", productCode: "TRF01", channel: "website", adId: null, adSetId: null, status: "new", isFake: false });
    const row = (await (await call(await mint(["command.read"]))).json()).data.ads_daily[0];
    expect(row).toMatchObject({ spend: null, pixel_purchases: null, oms_orders: 1, page: null });
  });

  it("NEVER carries a token or a customer field — not even when the rows hold them", async () => {
    await seed();
    const t = await mint(["command.read"]);
    const text = await (await call(t)).text();
    for (const secret of ["سارة", "الخطيب", "0791234567", "791234567", "شارع الجامعة", "عمّان", "العبدلي", "BC-777", "shop.example", "ad_id=1", "DRIVE-SECRET-1", "EAAqqqq", "accessToken", "customerName", "phone", "address", "barcode", "tokenHash", t, hashToken(t), "mbc_"]) expect(text, secret).not.toContain(secret);
    expect(() => assertSafe(JSON.parse(text))).not.toThrow();
  });

  it("every query selects named columns, none of them a customer, parcel, link or token column", async () => {
    await seed();
    await call(await mint(["command.read"]));
    const reads = h.selects.filter((s) => s.table !== "apiToken");
    expect(reads.length).toBeGreaterThan(5);
    const flat = (o: Record<string, unknown>, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]));
    const BAD = /(name$|phone|address|city|region|barcode|lpurl|adname|courier|token|key|secret|identifier|capi|collected|ordervalue|omsorderid|keyenc|driveFileId|scenario|notes|why|title)/i;
    for (const r of reads) {
      expect(r.select, `${r.table} has no select`).toBeTruthy();
      for (const col of flat(r.select!)) expect(BAD.test(col), `${r.table}.${col}`).toBe(false);
    }
  });

  it("is a read: calling it twice changes nothing but the token's last-use time", async () => {
    await seed();
    const t = await mint(["command.read"]);
    const before = JSON.stringify([h.db.insightDaily.rows, h.db.attributedOrder.rows, h.db.approval.rows, h.db.videoBankItem.rows, h.db.workflowRun.rows]);
    const a = await (await call(t)).json();
    const b = await (await call(t)).json();
    expect(JSON.stringify([h.db.insightDaily.rows, h.db.attributedOrder.rows, h.db.approval.rows, h.db.videoBankItem.rows, h.db.workflowRun.rows])).toBe(before);
    expect({ ...a, generated_at: 0 }).toEqual({ ...b, generated_at: 0 });
  });

  it("is limited to 60 calls a minute per token", async () => {
    const t = await mint(["command.read"]);
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await call(t)).status;
    expect(last).toBe(429);
  });
});

// ───────────────────────────── the owner's side ─────────────────────────────

describe("the owner issues and stops the token from the settings", () => {
  beforeEach(reset);
  const post = (body: unknown) => tokensPOST(new Request("https://mb.test/api/command/tokens", { method: "POST", body: JSON.stringify(body) }));

  it("makes a token with the scope command.read, shows it once, stores only its hash, and writes the audit without it", async () => {
    const r = await post({ name: "مركز القيادة" });
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.token).toMatch(/^mbc_/);
    expect(d.url).toBe("https://mb.test/api/v1/command/snapshot");
    const [row] = h.db.apiToken.rows;
    expect(row).toMatchObject({ scopes: ["command.read"], tokenHash: hashToken(d.token), prefix: d.token.slice(0, 10), createdById: "owner1" });
    expect(JSON.stringify(row)).not.toContain(d.token);
    expect(JSON.stringify(h.audits)).not.toContain(d.token);
    expect(h.audits.map((a) => a.action)).toEqual(["command.token_create"]);
    expect((await call(d.token)).status).toBe(200);
  });
  it("the list never shows a secret part, and the demo caller cannot make one", async () => {
    const d = await (await post({ name: "x" })).json();
    const list = await (await tokensGET()).json();
    expect(JSON.stringify(list)).not.toContain(d.token);
    expect(JSON.stringify(list)).not.toContain("tokenHash");
    h.caller = { id: "d", demo: true };
    expect((await post({ name: "y" })).status).toBe(403);
  });
  it("refuses an empty name and a sixth live token", async () => {
    expect((await post({ name: "  " })).status).toBe(400);
    for (let i = 0; i < 5; i++) expect((await post({ name: `t${i}` })).status).toBe(200);
    expect((await post({ name: "sixth" })).status).toBe(409);
  });
  it("revoking stops it at once; the row stays; a token of another door cannot be revoked here", async () => {
    const d = await (await post({ name: "x" })).json();
    expect((await call(d.token)).status).toBe(200);
    const id = h.db.apiToken.rows[0].id;
    const del = (i: string) => tokenDELETE(new Request("https://mb.test/x", { method: "DELETE" }), { params: Promise.resolve({ id: i }) });
    expect((await del(id)).status).toBe(200);
    expect((await call(d.token)).status).toBe(401);
    expect(h.db.apiToken.rows[0].revokedAt).toBeInstanceOf(Date);
    expect(h.audits.map((a) => a.action)).toContain("command.token_revoke");
    await mint(["mcp"]);
    expect((await del(h.db.apiToken.rows[1].id)).status).toBe(404);
  });
  it("no environment variable is involved: the door reads no process.env of its own", () => {
    for (const f of ["src/app/api/v1/command/snapshot/route.ts", "src/core/command-snapshot.ts", "src/server/command-snapshot.ts", "src/app/api/command/tokens/route.ts"]) expect(readFileSync(join(process.cwd(), f), "utf8"), f).not.toMatch(/process\.env/);
  });
});

describe("the other doors are as they were", () => {
  it("the studio's own token list leaves a command token out", () => {
    expect(readFileSync(join(process.cwd(), "src/app/api/studio/tokens/route.ts"), "utf8")).toContain('"command.read"');
  });
  it("the middleware lets the door through to its own token check, and only that path", () => {
    const src = readFileSync(join(process.cwd(), "src/middleware.ts"), "utf8");
    expect(src).toContain("\\/api\\/v1\\/command\\/");
  });
});
