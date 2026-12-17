/**
 * D368 · a group with no product: the product its names say (the YUVA hoodie from the campaign, the ad set or a video), else «بلا منتج»; the owner can say which product a campaign is («حدّد المنتج»), and the structure sync keeps his word.
 * The setting's door runs with a fake database and a fake settings store.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupsOf, totalsOf } from "@/core/ad-groups";
import { parseOwnerProducts, withOwnerProduct } from "@/core/owner-product";
import type { TableRow } from "@/lib/ads-table";

const s = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  campaigns: new Map<string, { metaId: string; name: string; productCode: string | null; productVia: string }>(),
  known: new Set<string>(),
  audits: [] as { type: string; target: string; after: unknown }[],
  caller: { id: "u1", role: "OWNER", demo: false } as { id: string; role: string; demo: boolean },
}));
vi.mock("@/server/db", () => ({
  db: {
    campaign: {
      findUnique: async ({ where }: { where: { metaId: string } }) => s.campaigns.get(where.metaId) ?? null,
      updateMany: async ({ where, data }: { where: { metaId: string }; data: { productCode: string | null; productVia: string } }) => { const c = s.campaigns.get(where.metaId); if (c) Object.assign(c, data); return { count: c ? 1 : 0 }; },
    },
    productEconomics: { findFirst: async ({ where }: { where: { productCode: string } }) => (s.known.has(where.productCode) ? { productCode: where.productCode } : null) },
  },
}));
vi.mock("@/server/settings", () => ({
  getSetting: async (k: string) => s.settings.get(k) ?? {},
  mutateSetting: async (k: string, fn: (cur: unknown) => Promise<{ value: unknown; result: unknown } | null>) => {
    const made = await fn(s.settings.get(k) ?? {});
    if (made) s.settings.set(k, made.value);
    return made ? { version: 1, value: made.value, result: made.result } : null;
  },
}));
vi.mock("@/server/audit", () => ({ audit: async (_a: unknown, type: string, t: { id: string }, d: { after: unknown }) => void s.audits.push({ type, target: t.id, after: d.after }) }));
vi.mock("@/server/auth", async () => {
  class HttpError extends Error { constructor(public status: number, m: string) { super(m); } }
  return {
    HttpError,
    requireCapability: async (cap: string) => { if (cap !== "owner_only" || s.caller.role !== "OWNER") throw new HttpError(403, "دورك ما بيسمح بهالإجراء"); return s.caller; },
    errorResponse: (e: { status?: number; message?: string }) => Response.json({ error: e.message ?? "خطأ" }, { status: e.status ?? 500 }),
  };
});
import { POST } from "@/app/api/campaigns/[id]/product/route";

const json = (body: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const ID = "1234567890";

beforeEach(() => {
  s.settings.clear();
  s.campaigns = new Map([[ID, { metaId: ID, name: "Page_X_SY", productCode: null, productVia: "none" }]]);
  s.known = new Set(["AAA"]);
  s.audits.length = 0;
  s.caller = { id: "u1", role: "OWNER", demo: false };
});

const m = (o: Record<string, number | null> = {}) => ({ spend: null, pixel: null, orders: null, costPerOrder: null, profit: null, ...o }) as never;
const node = (id: string, level: string, name: string, o: Record<string, unknown> = {}, children: unknown[] = []) => ({ id, level, name, status: "active", market: "SY", product: null, decoded: null, view: {}, tOrder: null, children, pages: [], isTest: false, m: m(), startTime: "2026-12-10T08:00:00Z", budget: 20, canScale: true, account: "act_1", ...o });

describe("the product of a group with none the table knows", () => {
  it("takes the family a name says (campaign, ad set or a video): AS166 of the hoodie is the hoodie, not «unknown»", () => {
    const camp = (c: string, a: string, v: string) => [node("c1", "campaign", c, {}, [node("s1", "adset", a, {}, [node("a1", "ad", v)])])] as unknown as TableRow[];
    expect(groupsOf(camp("YuvaHoodie_SY", "AS166", "V1"), { target: 3 })[0]!.name.product).toContain("الهودي");
    expect(groupsOf(camp("Page_SY", "AS166 hoodie", "V1"), { target: 3 })[0]!.productCode).toBe("YUVA");
    expect(groupsOf(camp("Page_SY", "AS166", "YuvaHoodie_V3"), { target: 3 })[0]!.productCode).toBe("YUVA");
  });
  it("«تكلفة كل منتج» names a family found from the ad set or a video by its label, not its raw code", () => {
    const g = [node("c1", "campaign", "Page_SY", {}, [node("s1", "adset", "AS1", { m: m({ spend: 10, orders: 2, costPerOrder: 5 }) }, [node("a1", "ad", "YuvaHoodie_V3")])])] as unknown as TableRow[];
    const t = totalsOf(groupsOf(g, { target: 3 }), new Map());
    expect(t.perProduct.map((p) => p.name)).toEqual([expect.stringContaining("الهودي")]);
  });
  it("a name that says nothing leaves it with no product (null: the card says «بلا منتج»), and a product the table knows is never replaced", () => {
    const none = [node("c1", "campaign", "Page_SY", {}, [node("s1", "adset", "AS166", {}, [node("a1", "ad", "V1")])])] as unknown as TableRow[];
    expect(groupsOf(none, { target: 3 })[0]!.name.product).toBeNull();
    expect(groupsOf(none, { target: 3 })[0]!.productCode).toBeNull();
    const known = [node("c1", "campaign", "YuvaHoodie_SY", { product: { code: "AAA", name: "حرير" } }, [node("s1", "adset", "AS166")])] as unknown as TableRow[];
    expect(groupsOf(known, { target: 3 })[0]!.productCode).toBe("AAA");
  });
});

describe("the owner's choices (pure)", () => {
  it("keeps only {campaign id: product code} pairs that read; adds, replaces and takes back", () => {
    expect(parseOwnerProducts({ [ID]: "AAA", abc: "AAA", "99999": 5, "88888": "bad code!" })).toEqual({ [ID]: "AAA" });
    expect(parseOwnerProducts(null)).toEqual({});
    expect(parseOwnerProducts([ID])).toEqual({});
    expect(withOwnerProduct({}, ID, "AAA")).toEqual({ [ID]: "AAA" });
    expect(withOwnerProduct({ [ID]: "AAA" }, ID, "BBB")).toEqual({ [ID]: "BBB" });
    expect(withOwnerProduct({ [ID]: "AAA" }, ID, null)).toEqual({});
    expect(withOwnerProduct({}, "abc", "AAA")).toEqual({});
  });
});

describe("POST /api/campaigns/[id]/product", () => {
  it("the owner says a known product: kept in the setting, the campaign takes it («owner»), one log line; the same word again writes nothing; null takes it back", async () => {
    const r = await POST(json({ productCode: "AAA" }), ctx(ID));
    expect(r.status).toBe(200);
    expect(s.settings.get("campaign.products")).toEqual({ [ID]: "AAA" });
    expect(s.campaigns.get(ID)).toMatchObject({ productCode: "AAA", productVia: "owner" });
    expect(s.audits).toEqual([{ type: "campaign.product", target: ID, after: { productCode: "AAA", name: "Page_X_SY" } }]);
    await POST(json({ productCode: "AAA" }), ctx(ID));
    expect(s.audits.length).toBe(1);
    await POST(json({ productCode: null }), ctx(ID));
    expect(s.settings.get("campaign.products")).toEqual({});
    expect(s.campaigns.get(ID)).toMatchObject({ productCode: null, productVia: "none" });
    expect(s.audits.length).toBe(2);
  });
  it("refuses: a campaign it does not know (404), a product the site does not know (422), a name that already says its product (409), a bad id or body (400), and anybody but the owner (403)", async () => {
    expect((await POST(json({ productCode: "AAA" }), ctx("9999999999"))).status).toBe(404);
    expect((await POST(json({ productCode: "ZZZ" }), ctx(ID))).status).toBe(422);
    s.campaigns.get(ID)!.productVia = "name";
    expect((await POST(json({ productCode: "AAA" }), ctx(ID))).status).toBe(409);
    s.campaigns.get(ID)!.productVia = "none";
    expect((await POST(json({ productCode: "AAA" }), ctx("abc"))).status).toBe(400);
    expect((await POST(json({ productCode: "bad code!" }), ctx(ID))).status).toBe(400);
    expect((await POST(json({ productCode: "AAA", extra: 1 }), ctx(ID))).status).toBe(400);
    expect((await POST(json({}), ctx(ID))).status).toBe(400);
    s.caller = { id: "u2", role: "MEMBER", demo: false };
    expect((await POST(json({ productCode: "AAA" }), ctx(ID))).status).toBe(403);
    expect(s.settings.has("campaign.products")).toBe(false);
  });
  it("in the demo it answers and writes nothing", async () => {
    s.caller = { id: "demo", role: "OWNER", demo: true };
    const r = await POST(json({ productCode: "AAA" }), ctx(ID));
    expect(((await r.json()) as { demo?: boolean }).demo).toBe(true);
    expect(s.settings.size).toBe(0);
  });
});

describe("what the pages and the sync read (source)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = (p: string) => readFileSync(p, "utf8");
  it("the sync keeps the owner's product when the name says none, and a name that says one still wins", () => {
    const t = src("src/jobs/meta-sync.ts");
    expect(t).toContain('getSetting("campaign.products")');
    expect(t).toMatch(/productCode: parsed\?\.productCode \?\? ownerProducts\[String\(c\.id\)\]/);
  });
  it("the ads page follows the header's country (cards, numbers, counts) and has no country dropdown of its own", () => {
    const t = src("src/components/ads/groups/ad-groups-screen.tsx");
    expect(t).toContain("selectedMarket(searchParams)");
    expect(t).toMatch(/\.filter\(\(g\) => !market \|\| g\.market === market\)/);
    expect(src("src/components/ads/groups/group-filters.tsx")).not.toContain("كل البلدان");
  });
});
