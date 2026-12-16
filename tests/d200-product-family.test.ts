/**
 * D200 · the product of a campaign from its fixed name `{page}_{PRODUCT}_{COUNTRY}_…`, by family and market: linked only when the OMS's own product (its Arabic name or the owner's alias) says the same thing in that market;
 * anything unsure is a proposal for the owner to confirm, never a silent link. And the worker's one-time tasks are readable from /api/health.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { marketKey, parseFamilyName, productFromFamily, type CatalogProduct, familyLineOf } from "@/core/product-family";
import { ONE_TIME_JOBS, briefStats, oneTimeRows, productLinksOf } from "@/core/one-time";

const h = vi.hoisted(() => ({ db: null as unknown as Record<string, any> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, makeTable } = await import("./helpers/fake-db");
  const base = makeFakeDb();
  const clock = () => new Date();
  h.db = Object.assign(base, {
    adSet: makeTable(() => ({}), [["metaId"]], clock),
    ad: makeTable(() => ({}), [["metaId"]], clock),
    productAlias: makeTable(() => ({}), [], clock),
    productEconomics: makeTable(() => ({}), [["productCode"]], clock),
  });
  return { db: h.db };
});
vi.mock("@/server/crypto", () => ({ decryptSecrets: () => null }));
vi.mock("@/server/settings", () => ({ getSetting: async () => [] }));

import { relinkProducts } from "@/jobs/meta-sync";

const catalog: CatalogProduct[] = [
  { code: "KAMAA-SY", name: "ماء الكمأة", market: "SY", aliases: [] },
  { code: "KAMAA-JO", name: "ماء الكمأة", market: "JO", aliases: [] },
  { code: "TIN-SY", name: "قطرة طنين الأذن", market: "SY", aliases: [] },
  { code: "LEG-1", name: "جهاز حرير للإزالة", market: "SY", aliases: [] },
  { code: "LEG-2", name: "جهاز فارا", market: "SY", aliases: [] },
  { code: "SCAR-SY", name: "منتج 77", market: "SY", aliases: [] },
];

describe("the family and the country of a name", () => {
  it("reads the product word and the country right after it", () => {
    const p = parseFamilyName("AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C01");
    expect(p?.family.label).toBe("ماء الكمأة");
    expect(p?.market).toBe("SY");
    expect(parseFamilyName("DawaCare_Cliarden_JO_X")?.market).toBe("JO");
  });
  it("a name with no family word is not read", () => {
    expect(parseFamilyName("حملة عادية")).toBeNull();
    expect(parseFamilyName("SY_TRF01_WEB_CRT_261026_C01")).toBeNull();
  });
  it("a stored market is read as letters, in English or Arabic", () => {
    expect(marketKey("sy")).toBe("SY");
    expect(marketKey("سوريا")).toBe("SY");
    expect(marketKey("الأردن")).toBe("JO");
    expect(marketKey(null)).toBeNull();
    expect(marketKey("مريخ")).toBeNull();
  });
});

describe("productFromFamily", () => {
  it("links to the one product of that market whose OMS name says the family", () => {
    expect(productFromFamily(["AsrarJamal_KamaaEye_SY_MSG"], catalog)).toMatchObject({ kind: "linked", code: "KAMAA-SY" });
    expect(productFromFamily(["AsrarJamal_KamaaEye_JO_MSG"], catalog)).toMatchObject({ kind: "linked", code: "KAMAA-JO" });
    expect(productFromFamily(["DawaCare_Cliarden_SY_MSG"], catalog)).toMatchObject({ kind: "linked", code: "TIN-SY" });
  });
  it("the market decides: the same family in a market with no such product is a proposal, not a link to another market", () => {
    const r = productFromFamily(["DawaCare_Cliarden_JO_MSG"], catalog);
    expect(r?.kind).toBe("proposal");
    expect(r && r.kind === "proposal" ? r.candidates : []).toEqual(["TIN-SY"]);
  });
  it("two products that say the same thing in the market are a proposal with both", () => {
    const r = productFromFamily(["Page_HareerLaser_SY_MSG"], catalog);
    expect(r).toMatchObject({ kind: "proposal", candidates: ["LEG-1", "LEG-2"] });
  });
  it("a code that only looks alike (the name does not say it) is proposed, never linked", () => {
    const r = productFromFamily(["PharmaCare_Scars_SY_MSG"], catalog);
    expect(r).toMatchObject({ kind: "proposal", candidates: ["SCAR-SY"] });
  });
  it("an alias the owner wrote counts as the OMS saying it", () => {
    const withAlias = catalog.map((p) => (p.code === "SCAR-SY" ? { ...p, aliases: ["كريم الندبات"] } : p));
    expect(productFromFamily(["PharmaCare_Scars_SY_MSG"], withAlias)).toMatchObject({ kind: "linked", code: "SCAR-SY" });
  });
  it("a product whose market is unknown may only be proposed", () => {
    const r = productFromFamily(["Page_KamaaEye_SY_MSG"], [{ code: "K-X", name: "ماء الكمأة", market: null, aliases: [] }]);
    expect(r).toMatchObject({ kind: "proposal", candidates: ["K-X"] });
  });
  it("no family word → null; the first name that has one wins", () => {
    expect(productFromFamily(["حملة", "عادي"], catalog)).toBeNull();
    expect(productFromFamily(["حملة", "Page_Cliarden_SY_X"], catalog)).toMatchObject({ kind: "linked", code: "TIN-SY" });
  });
});

describe("relinkProducts with the family", () => {
  beforeEach(() => {
    for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
    h.db.productEconomics.rows.push({ productCode: "KAMAA-SY", name: "ماء الكمأة", market: "SY" }, { productCode: "KAMAA-JO", name: "ماء الكمأة", market: "JO" }, { productCode: "SCAR-SY", name: "منتج 77", market: "SY" });
  });
  it("links the clear ones, leaves the unclear ones with a proposal, and never touches one that has a product", async () => {
    const acc = await h.db.adAccount.create({ data: { metaId: "act_1", name: "حساب", currency: "USD", timezone: "Asia/Amman", status: "ACTIVE" } });
    const mk = (id: string, name: string, extra: Record<string, unknown> = {}) => h.db.campaign.create({ data: { metaId: id, accountId: acc.id, name, status: "ACTIVE", productCode: null, ...extra } });
    const a = await mk("c1", "AsrarJamal_KamaaEye_SY_MSG_SALES_CBO_011226_C01");
    const b = await mk("c2", "PharmaCare_Scars_SY_MSG_SALES_CBO_011226_C01");
    const owned = await mk("c3", "AsrarJamal_KamaaEye_JO_MSG", { productCode: "KAMAA-SY", productVia: "name" });
    const out = await relinkProducts();
    expect(out.linked).toBe(1);
    expect(out.viaFamily).toBe(1);
    expect(out.unresolved).toEqual([expect.objectContaining({ name: b.name, candidates: ["SCAR-SY"], market: "SY" })]);
    expect(h.db.campaign.rows.find((c: any) => c.id === a.id)).toMatchObject({ productCode: "KAMAA-SY", productVia: "family" });
    expect(h.db.campaign.rows.find((c: any) => c.id === b.id).productCode).toBeNull();
    expect(h.db.campaign.rows.find((c: any) => c.id === owned.id)).toMatchObject({ productCode: "KAMAA-SY", productVia: "name" });
  });
});

describe("the one-time tasks as the owner reads them", () => {
  const at = (s: string) => new Date(s);
  it("one row per task in the worker's order; a task with no row is waiting", () => {
    const rows = oneTimeRows([{ job: "history.rebuild", slot: "v2", status: "ok", attempt: 1, startedAt: at("2026-12-05T01:00:00Z"), finishedAt: at("2026-12-05T01:20:00Z"), error: null, stats: { rows: 900, accounts: ["a", "b"] } }]);
    expect(rows.map((r) => r.job)).toEqual([...ONE_TIME_JOBS]);
    expect(rows.find((r) => r.job === "history.rebuild")).toMatchObject({ status: "ok", attempt: 1, stats: { rows: 900, accountsCount: 2 } });
    expect(rows.find((r) => r.job === "truth.currency")).toMatchObject({ status: "waiting", startedAt: null });
  });
  it("a failed one keeps its short error; an unknown status reads as failed", () => {
    const rows = oneTimeRows([
      { job: "history.rebuild", slot: "v2", status: "failed", attempt: 3, startedAt: at("2026-12-05T01:00:00Z"), finishedAt: at("2026-12-05T01:01:00Z"), error: "x".repeat(500), stats: null },
      { job: "truth.currency", slot: "v1", status: "weird", attempt: 1, startedAt: at("2026-12-05T01:00:00Z"), finishedAt: null, error: null, stats: null },
    ]);
    expect(rows.find((r) => r.job === "history.rebuild")?.error).toHaveLength(300);
    expect(rows.find((r) => r.job === "truth.currency")?.status).toBe("failed");
  });
  it("only the fixed slot counts", () => {
    // the D198 rows (`meta.backfill` · `truth.last62`, slot v1) and a run of another slot are history, not the one-time task
    const rows = oneTimeRows([
      { job: "history.rebuild", slot: "v1", status: "ok", attempt: 1, startedAt: at("2026-12-05T01:00:00Z"), finishedAt: null, error: null, stats: null },
      { job: "meta.backfill", slot: "v1", status: "ok", attempt: 1, startedAt: at("2026-12-05T01:00:00Z"), finishedAt: null, error: null, stats: null },
    ]);
    expect(rows.find((r) => r.job === "history.rebuild")?.status).toBe("waiting");
  });
  it("stats: numbers stay, lists become a count, nested ones are reduced the same way", () => {
    expect(briefStats({ a: 1, b: "x", c: [1, 2, 3], d: { e: [1], f: 2 }, g: null })).toEqual({ a: 1, b: "x", cCount: 3, d: { eCount: 1, f: 2 }, g: null });
    expect(briefStats({ spend: [{ account: "act_1", adRows: 10, meta: 12, list: [1] }] })).toEqual({ spend: [{ account: "act_1", adRows: 10, meta: 12, listCount: 1 }] });
    expect(briefStats(null)).toBeNull();
    expect(briefStats([1])).toBeNull();
  });
  it("the unlinked list is capped and counted", () => {
    const list = Array.from({ length: 40 }, (_, i) => ({ name: `n${i}` }));
    expect(productLinksOf({ unlinked: list, unlinkedCount: 40, viaFamily: 2 })).toMatchObject({ unlinkedCount: 40, viaFamily: 2 });
    expect(productLinksOf({ unlinked: list, unlinkedCount: 40 })?.unlinked).toHaveLength(30);
    expect(productLinksOf({})).toEqual({ unlinkedCount: 0, unlinked: [], viaFamily: 0 });
    expect(productLinksOf(null)).toBeNull();
  });
});

describe("D352 · the family words of the owner's campaigns, and a line for a family the OMS has no product for", () => {
  it("reads «YuvaHoodie» (and the other names of his campaigns) as their family, and the market after it", () => {
    expect(parseFamilyName("GreenStore_YuvaHoodie_SY_MSG_SALES_CBO_011226_C01")?.family.label).toContain("الهودي");
    expect(parseFamilyName("GreenStore_YuvaHoodie_SY_MSG_SALES_CBO_011226_C01")?.market).toBe("SY");
    for (const [name, label] of [["Page_KamaaEye_SY_x", "الكمأة"], ["Page_Cliarden_SY_x", "الطنين"], ["Page_Scars_SY_x", "الندبات"], ["Page_Hareer_SY_x", "حرير"]] as const) expect(parseFamilyName(name)?.family.label).toContain(label);
  });
  it("a word that only begins like a key is not a family (a page called Farah is not «fara»)", () => {
    expect(parseFamilyName("Page_Yu_SY_x")).toBeNull();
    expect(parseFamilyName("Farah_Random_SY_x")).toBeNull();
    expect(parseFamilyName("Yuvastore_Random_SY_x")).toBeNull();
    expect(parseFamilyName("Page_Random_SY_x")).toBeNull();
  });
  it("the line of a campaign with no product: the family's own code and Arabic name, and the market; none for a name with no family word", () => {
    expect(familyLineOf("GreenStore_YuvaHoodie_SY_MSG")).toEqual({ code: "YUVA", label: "الهودي (YUVA)", market: "SY" });
    expect(familyLineOf("Page_KamaaEye_JO_x")).toMatchObject({ code: "KAMAAEYE", market: "JO" });
    expect(familyLineOf("something else")).toBeNull();
    expect(familyLineOf(null)).toBeNull();
  });
});
