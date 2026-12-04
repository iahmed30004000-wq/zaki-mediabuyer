/**
 * The market of a campaign or a product that has none (T11 · D188). The site only SUGGESTS (`src/core/market-suggest.ts`): a token in the name, else the ad account's market. Nothing is written until the owner presses confirm on a row (or
 * «أكّد المقترحات»), or picks a country by hand for a row that has no suggestion. What he confirms is written on the campaign (`marketConfirmed`, kept by the structure sync while its name still says none) or, for a product, in the setting
 * `country.product_markets`. Never written on the ad account (that would place every campaign of the account) and never on Meta.
 */
import { campaignMarket } from "@/core/markets";
import { suggestMarket, suggestProductMarket, type MarketSuggestion } from "@/core/market-suggest";
import { isDemo } from "@/core/readiness";
import { audit, type Actor } from "./audit";
import { productHomeMarkets } from "./country";
import { db } from "./db";
import { loadPlaces } from "./places";
import { RunRefused } from "./workflows";
import { mutateSetting } from "./settings";

export interface SuggestRow {
  type: "campaign" | "product";
  key: string;
  name: string;
  /** one line under the name: the ad account, or the product's code */
  detail: string;
  suggestion: MarketSuggestion | null;
}

/** The countries a market can be confirmed to: the active ones of the settings (never «عام»: a market is a country). */
export async function marketChoices(): Promise<string[]> {
  const book = await loadPlaces().catch(() => null);
  return (book?.countries ?? []).filter((c) => c.active).map((c) => c.key);
}

/** Suggestions for the campaigns (by their Meta ids) that have no market. A campaign that has one by now is left out. */
export async function suggestForCampaigns(ids: readonly string[]): Promise<SuggestRow[]> {
  if (!ids.length || isDemo(process.env)) return [];
  const [rows, known] = await Promise.all([db.campaign.findMany({ where: { metaId: { in: [...ids] } }, select: { metaId: true, name: true, parsedMarket: true, account: { select: { name: true, market: true } } } }), marketChoices()]);
  return rows
    .filter((c) => !campaignMarket(c.parsedMarket, c.account?.market))
    .map((c) => ({ type: "campaign" as const, key: c.metaId, name: c.name, detail: c.account?.name ?? "", suggestion: suggestMarket({ name: c.name, accountMarket: c.account?.market ?? null, known }) }));
}

/** Suggestions for the products whose market nobody knows: the product's name and code and its campaigns' names, and the market of their accounts when they all agree. */
export async function suggestForProducts(products: readonly { code: string; name: string }[]): Promise<SuggestRow[]> {
  if (!products.length || isDemo(process.env)) return [];
  const codes = products.map((p) => p.code);
  const [campaigns, known] = await Promise.all([db.campaign.findMany({ where: { productCode: { in: codes } }, select: { productCode: true, name: true, account: { select: { market: true } } } }), marketChoices()]);
  return products.map((p) => {
    const mine = campaigns.filter((c) => c.productCode === p.code);
    return { type: "product" as const, key: p.code, name: p.name, detail: p.code, suggestion: suggestProductMarket({ code: p.code, name: p.name, campaignNames: mine.map((c) => c.name), accountMarkets: mine.map((c) => c.account?.market), known }) };
  });
}

export interface ConfirmItem {
  type: "campaign" | "product";
  key: string;
  market: string;
}

export interface ConfirmResult {
  done: number;
  failed: (ConfirmItem & { error: string })[];
}

/** Writes the markets the owner pressed confirm on (owner only: the caller checks). A refusal of one row is said for it and the rest still go. A row that has a market by now is refused, never overwritten. */
export async function confirmMarkets(items: readonly ConfirmItem[], actor: Actor): Promise<ConfirmResult> {
  const out: ConfirmResult = { done: 0, failed: [] };
  if (isDemo(process.env)) return out;
  const active = new Set(await marketChoices());
  const homes = items.some((i) => i.type === "product") ? await productHomeMarkets() : new Map<string, string | null>();
  for (const it of items) {
    try {
      const market = it.market.trim().toUpperCase();
      if (!active.has(market)) throw new RunRefused(`ناقص: البلد «${it.market}» — ضيفه أو فعّله من الإعدادات ← متقدّم ← البلدان والمتاجر`);
      if (it.type === "campaign") {
        const row = await db.campaign.findUnique({ where: { metaId: it.key }, select: { id: true, parsedMarket: true, account: { select: { market: true } } } });
        if (!row) throw new RunRefused("الحملة مش موجودة");
        if (campaignMarket(row.parsedMarket, row.account?.market)) throw new RunRefused("الحملة إلها سوق هلق، ما بنغيّره");
        await db.campaign.update({ where: { metaId: it.key }, data: { marketConfirmed: market, parsedMarket: market } });
        await audit(actor, "campaign.market_confirm", { type: "campaign", id: it.key }, { after: { market } });
      } else {
        if (homes.get(it.key)) throw new RunRefused("المنتج إله سوق هلق، ما بنغيّره");
        await mutateSetting("country.product_markets", async (cur) => ({ value: { ...cur, [it.key]: market }, result: null }), actor.id ?? null);
        await audit(actor, "product.market_confirm", { type: "product", id: it.key }, { after: { market } });
      }
      out.done++;
    } catch (e) {
      out.failed.push({ ...it, error: e instanceof RunRefused || e instanceof Error ? e.message : "صار خطأ" });
    }
  }
  return out;
}
