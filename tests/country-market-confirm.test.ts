/**
 * T11 · D188, PR 5: a campaign or a product with no market gets a SUGGESTION (a token in its name, else the ad account's market) beside its row in the unplaced list, with one confirm button per row and «أكّد المقترحات» for all;
 * nothing is written until the owner presses; a row with no suggestion stays manual; what already has a market is never overwritten. No customer data in any row here.
 */
import { createElement as el } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, allowed: true }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: false };
  },
}));

import { POST } from "@/app/api/country/market/route";
import { MarketSuggestList, type SuggestItem } from "@/components/ads/market-suggest-list";
import { DEFAULT_COUNTRIES } from "@/core/places";
import { confirmMarkets, suggestForCampaigns, suggestForProducts } from "@/server/market-confirm";
import { productHomeMarkets } from "@/server/country";

type Rows = Record<string, any>[];
const rows = (t: unknown) => (t as { rows: Rows }).rows;
const owner = { type: "user" as const, id: "u1" };
const campaign = (metaId: string, name: string, account: { name: string; market: string | null }, over: Record<string, unknown> = {}) => h.db.campaign.create({ data: { metaId, name, status: "ACTIVE", account, productCode: null, ...over } });

beforeEach(async () => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.allowed = true;
  for (const c of DEFAULT_COUNTRIES) await h.db.country.create({ data: { ...c } });
});

describe("the suggestion beside a campaign with no market", () => {
  it("a token in the name suggests; two countries or no token suggests nothing; a campaign that has a market is not in the list; and reading writes nothing", async () => {
    await campaign("c1", "TRF_SY_scale_1", { name: "حساب أ", market: null });
    await campaign("c2", "حملة قديمة", { name: "حساب أ", market: null });
    await campaign("c3", "TRF_SY_JO_mix", { name: "حساب أ", market: null });
    await campaign("c4", "TRF_JO_x", { name: "حساب ب", market: "SY" });
    const before = JSON.stringify(rows(h.db.campaign));
    const list = await suggestForCampaigns(["c1", "c2", "c3", "c4"]);
    expect(list.map((r) => [r.key, r.suggestion?.market ?? null, r.suggestion?.source ?? null])).toEqual([["c1", "SY", "name"], ["c2", null, null], ["c3", null, null]]);
    expect(JSON.stringify(rows(h.db.campaign))).toBe(before);
  });
  it("a product reads its name and its campaigns' names, and the account market only when all its accounts agree", async () => {
    await campaign("c1", "TRF_JO_a", { name: "حساب", market: null }, { productCode: "TRF" });
    await campaign("c2", "قديمة", { name: "حساب", market: "SY" }, { productCode: "OLD" });
    const list = await suggestForProducts([{ code: "TRF", name: "ترافل" }, { code: "OLD", name: "قديم" }, { code: "NONE", name: "بلا حملات" }]);
    expect(list.map((r) => [r.key, r.suggestion?.market ?? null, r.suggestion?.source ?? null])).toEqual([["TRF", "JO", "name"], ["OLD", "SY", "account"], ["NONE", null, null]]);
  });
});

describe("nothing is written until the owner confirms", () => {
  it("confirming a campaign writes its market (and keeps it for the sync); a pick by hand for a row with no suggestion works the same", async () => {
    await campaign("c1", "TRF_SY_scale_1", { name: "حساب أ", market: null });
    await campaign("c2", "حملة قديمة", { name: "حساب أ", market: null });
    const r = await confirmMarkets([{ type: "campaign", key: "c1", market: "SY" }, { type: "campaign", key: "c2", market: "JO" }], owner);
    expect(r).toEqual({ done: 2, failed: [] });
    const c = (id: string) => rows(h.db.campaign).find((x) => x.metaId === id)!;
    expect(c("c1")).toMatchObject({ parsedMarket: "SY", marketConfirmed: "SY" });
    expect(c("c2")).toMatchObject({ parsedMarket: "JO", marketConfirmed: "JO" });
  });
  it("a campaign that has a market by now, a country that is not active, and a campaign that is gone are refused, each in words; the rest still go", async () => {
    await campaign("c1", "TRF_SY_scale_1", { name: "حساب أ", market: null });
    await campaign("c2", "has", { name: "حساب", market: "SY" });
    await campaign("c3", "any", { name: "حساب", market: null });
    const r = await confirmMarkets([{ type: "campaign", key: "c2", market: "JO" }, { type: "campaign", key: "c3", market: "QQ" }, { type: "campaign", key: "nope", market: "SY" }, { type: "campaign", key: "c1", market: "SY" }], owner);
    expect(r.done).toBe(1);
    expect(r.failed.map((f) => f.key)).toEqual(["c2", "c3", "nope"]);
    expect(rows(h.db.campaign).find((x) => x.metaId === "c2")!.parsedMarket ?? null).toBeNull();
    expect(r.failed[1]!.error).toContain("QQ");
  });
  it("confirming a product writes it as the owner's setting, and the country screens read it as the product's market", async () => {
    await campaign("c1", "قديمة", { name: "حساب", market: null }, { productCode: "TRF" });
    expect((await productHomeMarkets()).get("TRF")).toBeNull();
    const r = await confirmMarkets([{ type: "product", key: "TRF", market: "jo" }], owner);
    expect(r).toEqual({ done: 1, failed: [] });
    expect((await productHomeMarkets()).get("TRF")).toBe("JO");
    // one that has a market is not overwritten
    const again = await confirmMarkets([{ type: "product", key: "TRF", market: "SY" }], owner);
    expect(again.done).toBe(0);
    expect((await productHomeMarkets()).get("TRF")).toBe("JO");
  });
});

describe("POST /api/country/market", () => {
  const post = (body: unknown) => POST(new Request("http://x.test/api/country/market", { method: "POST", body: JSON.stringify(body) }));
  it("owner only; a body that is not understood is a 400; a good one writes", async () => {
    await campaign("c1", "TRF_SY_scale_1", { name: "حساب أ", market: null });
    h.allowed = false;
    expect((await post({ items: [{ type: "campaign", key: "c1", market: "SY" }] })).status).toBe(403);
    expect(rows(h.db.campaign)[0]!.parsedMarket ?? null).toBeNull();
    h.allowed = true;
    expect((await post({ items: [] })).status).toBe(400);
    expect((await post({ items: [{ type: "campaign", key: "c1", market: "SY", extra: 1 }] })).status).toBe(400);
    const ok = await post({ items: [{ type: "campaign", key: "c1", market: "SY" }] });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, done: 1, failed: [] });
    expect(rows(h.db.campaign)[0]!.parsedMarket).toBe("SY");
  });
});

describe("the list as drawn", () => {
  const options = [{ key: "SY", label: "سوريا" }, { key: "JO", label: "الأردن" }, { key: "all", label: "عام" }];
  const item = (key: string, market: string | null, source: "name" | "account" = "name"): SuggestItem => ({ type: "campaign", key, name: `حملة ${key}`, detail: "حساب أ", suggestion: market ? { market, source } : null });
  it("a row with a suggestion shows it with its own confirm; the bulk button counts them; a row without one is manual (a country menu, no «عام»)", () => {
    const html = render(el(MarketSuggestList, { items: [item("a", "SY"), item("b", "JO", "account"), item("c", null)], options, canConfirm: true }));
    expect(html).toContain("أكّد المقترحات (2)");
    expect(html).toContain("مقترح: سوريا · من الاسم");
    expect(html).toContain("مقترح: الأردن · من حساب الإعلان");
    expect(html.match(/>أكّد</g)).toHaveLength(2);
    expect(html).toContain("ما في اقتراح");
    expect(html).toContain("اختار البلد");
    expect(html).not.toContain(">عام<");
  });
  it("somebody who is not the owner reads the suggestions and has no button; no suggestions at all means no bulk button", () => {
    const html = render(el(MarketSuggestList, { items: [item("a", "SY")], options, canConfirm: false }));
    expect(html).toContain("مقترح: سوريا");
    expect(html).not.toContain(">أكّد<");
    expect(html).not.toContain("أكّد المقترحات (");
    expect(render(el(MarketSuggestList, { items: [item("c", null)], options, canConfirm: true }))).not.toContain("أكّد المقترحات (");
  });
});
