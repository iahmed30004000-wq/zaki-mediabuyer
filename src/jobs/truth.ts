/**
 * oms.sync + truth.compute (spec 13.6). Orders come in (upsert on the OMS id), then the truth of every ad and every
 * product is computed per day from the archive: Meta's spend × (1 + fx fee) against the OMS outcomes, through the one
 * calculator (src/core/economics.ts). Confirm rates use MATURE orders only (6.6).
 *
 * v6 · P11: every amount is turned into dollars at the owner's rates BEFORE it is added (spend in the account's currency,
 * orders in theirs). An amount with no rate makes the figures that stand on it unknown, and the row says which currency —
 * it is never added as if it were dollars, never left out quietly. A product seen in two markets gets a row per market.
 */
import Decimal from "decimal.js";
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { omsBaseUrl, omsToken } from "@/server/env";
import { computeTruth } from "@/core/economics";
import { BASE_CURRENCY, normalizeCurrency, rateTable, sumUsd, toUsd, type RateTable } from "@/core/currency";
import { campaignMarket, catalogueConflicts, isMarket, orderConflicts, splitKey, type ProductConflict } from "@/core/markets";
import { encodeGap } from "@/core/truth-money";
import { productFromNames } from "@/core/naming";
import { loadProductMarkets, loadRates, objectCurrencies, spendConverter } from "@/server/money";
import { setSetting } from "@/server/settings";
import { forget } from "@/server/memo";
import { loadLinkBook } from "@/server/market-links";
import { placeOrder } from "@/core/market-link";
import { marketFromOms, type MarketBook } from "@/core/product-market";
import { loadPlaces } from "@/server/places";
import { courierFields, readCatalogue, readOrders, safeAttributedOrder, type OmsOptions, type OmsOrder, type OmsProduct } from "@/adapters/oms";
import { countedFilter } from "@/server/counted-orders";

export function omsOptions(fetchImpl?: typeof fetch): OmsOptions | null {
  const baseUrl = omsBaseUrl() ?? undefined;
  const token = omsToken() ?? undefined;
  return baseUrl && token ? { baseUrl, token, fetch: fetchImpl } : null;
}

/**
 * One OMS product as the economics row. `update` carries only the figures the OMS actually sent, so a null never wipes
 * a number the owner typed in Settings (P0.9); `create` fills the missing ones with 0, and the row keeps the default
 * source «estimate», which every screen shows as «تقدير». Stock days are whole days in this table.
 *
 * v6 · P11: the table is dollars. `unit_cost_usd` is dollars by its name; the prices and the fees are in the product's own
 * currency, so they are converted at the owner's rates — and with no rate they are NOT written (`missing` names the currency).
 */
export function economicsFromOms(p: OmsProduct, rates: RateTable = rateTable({}), market?: string | null) {
  const update: { name: string; price?: string; unitCost?: string; deliveryFee?: string; returnFee?: string; codFeePct?: string; stockDays?: number | null } = { name: p.name };
  const currency = p.currency ?? BASE_CURRENCY;
  const missing = new Set<string>();
  const dollars = (v: string) => {
    if (normalizeCurrency(currency) === BASE_CURRENCY) return v;
    const c = toUsd(v, currency, rates);
    if (c.usd === null) missing.add(c.missing!);
    return c.usd?.toDecimalPlaces(2).toString();
  };
  const price = p.price_options?.[0]?.price;
  const money = { price, deliveryFee: p.delivery_fee, returnFee: p.return_fee };
  for (const [k, v] of Object.entries(money) as [keyof typeof money, string | null | undefined][]) {
    if (v == null) continue;
    const usd = dollars(v);
    if (usd !== undefined) update[k] = usd;
  }
  if (p.unit_cost_usd != null) update.unitCost = p.unit_cost_usd;
  if (p.cod_fee_pct != null) update.codFeePct = p.cod_fee_pct;
  if (p.stock_days !== undefined) update.stockDays = p.stock_days === null ? null : Math.round(p.stock_days);
  const create = { productCode: p.code, market: market ?? OLD_DEFAULT_MARKET, confirmCost: 0.3, price: "0", unitCost: "0", deliveryFee: "0", returnFee: "0", codFeePct: "0", stockDays: null as number | null, ...update };
  return { create, update, missing: [...missing] };
}

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 600);

/** D225: the products whose market the owner set by hand have an audit row (`/api/products` writes one at every save); the OMS never moves those. */
async function ownerTyped(codes: string[]): Promise<Set<string>> {
  if (!codes.length) return new Set();
  // when the audit cannot be read nothing is known about the owner's hand: every product counts as his and none is moved
  const rows = await (async () => db.auditLog.findMany({ where: { targetType: "product", targetId: { in: codes } }, select: { targetId: true } }))().catch(() => null);
  return rows ? new Set(rows.map((r) => r.targetId ?? "")) : new Set(codes);
}

/** The catalogue half of a pull: every product with a single meaning is written, whatever happens to the orders afterwards. */
async function pullProducts(o: OmsOptions) {
  const rates = await loadRates();
  const { products: catalogue, costsRefused } = await readCatalogue(o);
  // a code the catalogue lists twice with different figures is two products under one name: neither is taken
  const clashes = catalogueConflicts(catalogue.map((p) => ({ code: p.code, name: p.name, currency: p.currency, price: p.price_options?.[0]?.price, unitCost: p.unit_cost_usd })));
  const refused = new Set(clashes.map((c) => c.code));
  const noRate = new Set<string>();
  let cleared = false;
  // D225: the market a product is sold in comes from the OMS (the products door sends the currency of the prices and not the store's id — the contract has no such field — so that is what places it; `marketFromOms` also reads a store id the day the contract carries one) read through the site's book of countries and stores
  const places: MarketBook | null = await loadPlaces().catch(() => null);
  const typed = await ownerTyped(catalogue.map((p) => p.code));
  const placed = new Map<string, string>();
  let marketsChanged = 0;
  for (const p of catalogue) {
    if (refused.has(p.code)) continue;
    const found = places ? marketFromOms({ currency: p.currency }, places) : null;
    const { create, update, missing } = economicsFromOms(p, rates, found?.market);
    missing.forEach((c) => noRate.add(c));
    // the mark follows the pull: set while a price or a fee cannot be turned into dollars (whatever the row holds is then not read), cleared once it can
    const moneyMissing = missing.length ? missing.join(",") : null;
    const old = await db.productEconomics.findUnique({ where: { productCode: p.code }, select: { moneyMissing: true, market: true } });
    if (old?.moneyMissing && !moneyMissing) cleared = true;
    // a market the OMS made known corrects the row — also one sitting on the old default — unless the owner wrote it
    const fix = found && old && old.market !== found.market && !typed.has(p.code) ? { market: found.market } : {};
    if (found && !typed.has(p.code)) placed.set(p.code, found.market);
    if (fix.market) marketsChanged++;
    await db.productEconomics.upsert({ where: { productCode: p.code }, create: { ...create, moneyMissing }, update: { ...update, ...fix, moneyMissing } });
    for (const alias of p.aliases ?? []) {
      await db.productAlias.upsert({ where: { productCode_alias: { productCode: p.code, alias } }, create: { productCode: p.code, alias }, update: {} });
    }
  }
  // a stock reading that cannot be kept never fails the catalogue half of the pull
  const stockSnapshots = await noteStock(catalogue.filter((p) => !refused.has(p.code))).catch(() => 0);
  return { catalogue, clashes, costsRefused, cleared, missingRates: [...noRate].sort(), placed, marketsChanged, stockSnapshots };
}

/** D229: how long an unchanged stock reading from the OMS counts as the latest word before it is written again (the readiness line asks for a reading from the last 24 hours). */
const STOCK_REWRITE_MS = 12 * 3_600_000;

/**
 * D229: the OMS sends each product's days of cover (`stock_days`) with the catalogue. It was only put on the product's row, so «المخزون: في قراءة من آخر 24 ساعة» stayed red until an agent pushed a
 * reading by hand. Now a reading is kept as a snapshot (source «oms») when the product has none from the last 12 hours or the number moved. A product the OMS sends no figure for gets nothing.
 */
async function noteStock(catalogue: OmsProduct[], now = new Date()): Promise<number> {
  const withStock = catalogue.filter((p) => typeof p.stock_days === "number" && Number.isFinite(p.stock_days) && p.stock_days >= 0);
  if (!withStock.length) return 0;
  const recent = await db.stockSnapshot.findMany({ where: { source: "oms", at: { gte: new Date(now.getTime() - STOCK_REWRITE_MS) }, productCode: { in: withStock.map((p) => p.code) } }, orderBy: { at: "desc" }, select: { productCode: true, daysCover: true } });
  const last = new Map<string, number>();
  for (const r of recent) if (!last.has(r.productCode)) last.set(r.productCode, Number(r.daysCover));
  let n = 0;
  for (const p of withStock) {
    const days = Math.round(p.stock_days! * 10) / 10;
    if (last.get(p.code) === days) continue;
    await db.stockSnapshot.create({ data: { productCode: p.code, units: null, daysCover: days, source: "oms", at: now } });
    n++;
  }
  return n;
}

/** The orders half of a pull. */
async function pullOrders(o: OmsOptions, since: Date) {
  const windowH = await getSetting("truth.confirm_window_h");
  const raws: OmsOrder[] = await readOrders(o, since);
  // the OMS is the truth: order rows made from a tally Claude pushed (method «mcp») for the days it just read step aside
  await db.attributedOrder.deleteMany({ where: { method: "mcp", createdAtOms: { gte: since } } });
  let orders = 0;
  let scrubbedOrders = 0;
  // D218: an order of a country the OMS spells in a way the site does not hold is placed by the store it came from (the id the OMS knows the store by); one that no store explains is kept as it came and shown as «غير مربوط»
  const book = await loadLinkBook().catch(() => null);
  for (const raw of raws) {
    const { row, scrubbed } = safeAttributedOrder(raw, windowH);
    if (book) row.market = placeOrder({ country: row.market, storeId: row.storeId }, book);
    if (scrubbed.length) scrubbedOrders++;
    await db.attributedOrder.upsert({ where: { omsOrderId: row.omsOrderId }, create: row, update: row });
    orders++;
  }
  await noteCouriers(raws);
  return { orders, scrubbedOrders, codes: raws.map((r) => r.product_code) };
}

/** A8: a courier the orders name gets its row by itself; its name and «has an API» follow the OMS, the address stays the owner's. */
async function noteCouriers(raws: OmsOrder[]): Promise<void> {
  const seen = new Map(raws.map(courierFields).flatMap((c) => (c.courierCode ? [[c.courierCode, c] as const] : [])));
  for (const [code, c] of seen) {
    const data = { name: c.courierName ?? code, hasApi: c.courierHasApi ?? false, source: "oms" };
    await db.courier.upsert({ where: { code }, create: { code, ...data }, update: data });
  }
}

/**
 * One pull of the OMS: the products, then the orders — two halves that fail apart (audit fix A1). A failed catalogue never keeps the orders out, and failed
 * orders never undo the products. A pull whose orders did not arrive is a FAILED run (the numbers stand on the orders: it backs off and is said); a pull
 * whose catalogue failed, or came without its cost fields, is a run that says so (`productsError`, `costsRefused`).
 */
export async function syncOms(o: OmsOptions, since: Date) {
  let products: Awaited<ReturnType<typeof pullProducts>> | null = null;
  let productsError: string | null = null;
  try {
    products = await pullProducts(o);
  } catch (e) {
    productsError = reasonOf(e);
  }
  let pulled: Awaited<ReturnType<typeof pullOrders>> | null = null;
  let ordersError: string | null = null;
  try {
    pulled = await pullOrders(o, since);
  } catch (e) {
    ordersError = reasonOf(e);
  }
  const codes = [...new Set(products?.catalogue.map((p) => p.code) ?? [])];
  // D225: a product the OMS placed is not placed again by its orders; the campaigns that were waiting for the right market link now, not at the next Meta pull
  if (codes.length) await placeDefaultMarkets(codes.filter((c) => !products?.placed.has(c)));
  if (products?.marketsChanged) {
    forget("numbers:");
    await import("@/jobs/meta-sync").then((m) => m.relinkProducts()).catch(() => undefined);
  }
  const conflicts = await recordConflicts(products?.clashes ?? [], [...new Set([...codes, ...(pulled?.codes ?? [])])]);
  // a product's money became readable: the days that were waiting for it are worked out again
  if (products?.cleared) await rebuildTruth();
  // the orders first: the sentence the owner reads is about the half the numbers stand on
  // every refusal of the pull is in the one error, so every missing permission is said at once
  if (ordersError !== null) throw new Error([ordersError, productsError, products?.costsRefused].filter(Boolean).join(" · "));
  return {
    orders: pulled!.orders,
    ...(pulled!.scrubbedOrders ? { scrubbedOrders: pulled!.scrubbedOrders } : {}),
    products: products?.catalogue.length ?? 0,
    conflicts,
    missingRates: products?.missingRates ?? [],
    ...(productsError === null ? {} : { productsError }),
    ...(products?.costsRefused ? { costsRefused: products.costsRefused } : {}),
  };
}

/** The market every product row used to be created with. */
const OLD_DEFAULT_MARKET = "SY";

/**
 * The catalogue carries no country, and a row used to be born «SY». While the owner never saved the product himself, a row still on that default whose orders and
 * campaigns show exactly ONE market, and not that one, takes it — so that one stray order from a third country later does not leave the product with no home.
 * A market the owner wrote is never rewritten.
 */
async function placeDefaultMarkets(codes: string[]): Promise<void> {
  if (!codes.length) return;
  const onDefault = (await db.productEconomics.findMany({ where: { productCode: { in: codes }, market: OLD_DEFAULT_MARKET }, select: { productCode: true, market: true } })).filter((e) => e.market === OLD_DEFAULT_MARKET);
  if (!onDefault.length) return;
  const markets = await loadProductMarkets();
  for (const { productCode } of onDefault) {
    const seen = markets.marketsOf(productCode);
    if (seen.length !== 1 || seen[0] === OLD_DEFAULT_MARKET || !isMarket(seen[0])) continue;
    if (await db.auditLog.findFirst({ where: { targetType: "product", targetId: productCode }, select: { id: true } })) continue;
    await db.productEconomics.updateMany({ where: { productCode }, data: { market: seen[0] } });
  }
}

/** How far back the stored truth is rebuilt when a rate or a product's money changes: the two months the reports read. */
const REBUILD_DAYS = 62;
const MAX_OLD_DAYS = 90;

/**
 * Works the stored truth out again for the days it can be wrong about money, and no other: days of the last two months that hold an amount in another
 * currency (an order, or an account that bills in it), and any older day still marked as missing something.
 */
export async function rebuildTruth(now = new Date()) {
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const since = new Date(today.getTime() - REBUILD_DAYS * DAY);
  const objects = await objectCurrencies();
  const foreignObjects = [...objects].filter(([, currency]) => normalizeCurrency(currency) !== BASE_CURRENCY).map(([id]) => id);
  const [orders, spend, holed] = await Promise.all([
    db.attributedOrder.findMany({ where: { createdAtOms: { gte: since }, isFake: false, currency: { not: BASE_CURRENCY } }, select: { createdAtOms: true } }),
    db.insightDaily.findMany({ where: { level: "ad", date: { gte: since }, OR: [{ objectId: { in: foreignObjects } }, { currency: { notIn: [BASE_CURRENCY] } }] }, select: { date: true }, distinct: ["date"] }),
    db.truthDaily.findMany({ where: { OR: [{ spendMissing: { not: null } }, { moneyMissing: { not: null } }] }, select: { date: true }, distinct: ["date"], orderBy: { date: "desc" }, take: MAX_OLD_DAYS }),
  ]);
  const days = [...new Set([...orders.map((o) => dayKey(o.createdAtOms)), ...spend.map((i) => dayKey(i.date)), ...holed.map((h) => dayKey(h.date))])].sort();
  let truthRows = 0;
  for (const d of days) {
    const date = new Date(`${d}T00:00:00Z`);
    truthRows += (await computeTruthDays(date, date, now)).truthRows;
  }
  return { days: days.length, truthRows };
}

/** D198: how far back the one-time rebuild of the truth reaches (the days the numbers' screens still read) */
export const TRUTH_REBUILD_DAYS = 62;

/** The truth of the last `days` days up to today, worked out again from what is stored now — for days whose spend came in after their truth was computed. */
export async function rebuildLastDays(now = new Date(), days = TRUTH_REBUILD_DAYS) {
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return computeTruthDays(new Date(today.getTime() - days * DAY), today, now);
}

/** Keeps the list of codes that say two different things, and raises one alert the first time each is seen. Returns how many of THIS pull's codes have one. */
async function recordConflicts(clashes: ProductConflict[], codes: string[]): Promise<number> {
  if (!codes.length) return 0;
  const rows = await db.attributedOrder.groupBy({ by: ["productCode", "market", "currency"], where: { productCode: { in: codes }, isFake: false, method: { not: "mcp" } }, _count: { _all: true } });
  const found = [...clashes, ...orderConflicts(rows.map((r) => ({ code: r.productCode, market: r.market, currency: r.currency })))];
  const stored = await getSetting("oms.product_conflicts");
  const before = Array.isArray(stored) ? stored : [];
  const keyOf = (c: ProductConflict) => `${c.code}:${c.kind}`;
  const known = new Set(before.map(keyOf));
  for (const c of found) if (!known.has(keyOf(c))) await db.alert.create({ data: { kind: "oms.product_conflict", tone: "warn", text: c.text, href: "/settings/products" } });
  const looked = new Set(codes);
  const next = [...before.filter((c) => !looked.has(c.code)), ...found].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
  if (JSON.stringify(next) !== JSON.stringify(before)) await setSetting("oms.product_conflicts", next, null);
  return found.length;
}

const DAY = 86_400_000;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const CONFIRMED = new Set(["confirmed", "shipped", "delivered", "returned"]);
const SHIPPED = new Set(["shipped", "delivered", "returned"]);

/** The truth of every ad and product for each day in [from, to] (UTC dates of the archive). */
export async function computeTruthDays(from: Date, to: Date, now = new Date()) {
  const fx = new Decimal(String(await getSetting("economics.fx_fee")));
  const overhead = new Decimal(String(await getSetting("economics.overhead_factor")));
  const products = new Map((await db.productEconomics.findMany()).map((p) => [p.productCode, p]));
  const ads = await db.ad.findMany({ include: { adSet: { include: { campaign: { include: { account: true } } } } } });
  // D198: a campaign with no product of its own takes it from the names under it (its ad set's, its ad's) through the aliases — the same rule the sync writes down, so a day recomputed before the sync's link still places the spend
  const aliasRows = await db.productAlias.findMany();
  const aliasList = [...products.values()].map((p) => ({ code: p.productCode, name: p.name, aliases: aliasRows.filter((r) => r.productCode === p.productCode).map((r) => r.alias) }));
  const productOfAd = new Map(ads.map((a) => [a.metaId, a.adSet.campaign.productCode ?? productFromNames([a.adSet.campaign.name, a.adSet.name, a.name], aliasList)?.code ?? null]));
  const marketOfAd = new Map(ads.map((a) => [a.metaId, campaignMarket(a.adSet.campaign.parsedMarket, a.adSet.campaign.account?.market)]));
  const money = await spendConverter();
  const markets = await loadProductMarkets();
  let written = 0;
  // the owner's list is read once for the whole stretch, not once a day
  const counted = await countedFilter();

  for (let t = from.getTime(); t <= to.getTime(); t += DAY) {
    const date = new Date(t);
    const next = new Date(t + DAY);
    const insights = await db.insightDaily.findMany({ where: { level: "ad", date } });
    const orders = await db.attributedOrder.findMany({ where: { createdAtOms: { gte: date, lt: next }, isFake: false, ...counted } });

    // group by ad, then by product (and by market for a product seen in two)
    const groups = new Map<string, { level: "ad" | "product"; id: string; product: string | null; spend: Decimal; spendFx: Set<string>; foreign: boolean; list: typeof orders }>();
    const group = (level: "ad" | "product", id: string, product: string | null) => {
      const k = `${level}:${id}`;
      if (!groups.has(k)) groups.set(k, { level, id, product, spend: new Decimal(0), spendFx: new Set(), foreign: false, list: [] });
      return groups.get(k)!;
    };
    for (const i of insights) {
      const product = productOfAd.get(i.objectId) ?? null;
      const market = marketOfAd.get(i.objectId) ?? null;
      const dollars = money.usd(i);
      const targets = [group("ad", i.objectId, product), ...(product ? [group("product", markets.keyOf(product, market), product)] : [])];
      for (const g of targets) {
        if (dollars.usd === null) g.spendFx.add(dollars.missing!);
        else g.spend = g.spend.plus(dollars.usd);
        if (product && !markets.isHome(product, market)) g.foreign = true;
      }
    }
    for (const o of orders) {
      const targets = [...(o.adId ? [group("ad", o.adId, o.productCode)] : []), group("product", markets.keyOf(o.productCode, o.market), o.productCode)];
      for (const g of targets) {
        g.list.push(o);
        if (!markets.isHome(o.productCode, o.market)) g.foreign = true;
      }
    }

    // a product seen in two markets: its older merged rows of this day step aside for the rows per market
    for (const code of new Set([...groups.values()].filter((g) => g.level === "product" && markets.isSplit(splitKey(g.id).code)).map((g) => splitKey(g.id).code))) {
      const keys = [...groups.values()].filter((g) => g.level === "product").map((g) => g.id);
      await db.truthDaily.deleteMany({ where: { level: "product", date, OR: [{ objectId: code }, { objectId: { startsWith: `${code}@` } }], NOT: { objectId: { in: keys } } } });
    }

    for (const g of groups.values()) {
      // a product's economics belong to its home market: another market's money is unknown, never worked out with them —
      // and neither are prices or fees the OMS sent in a currency with no rate
      const row = g.product && !g.foreign ? products.get(g.product) : undefined;
      const economicsFx = row?.moneyMissing ? row.moneyMissing.split(",") : [];
      const p = economicsFx.length ? undefined : row;
      const noEconomics = g.foreign;
      const mature = g.list.filter((o) => o.matureAt <= now);
      const shipped = g.list.filter((o) => SHIPPED.has(o.status));
      const delivered = g.list.filter((o) => o.status === "delivered");
      const returned = g.list.filter((o) => o.status === "returned");
      const revenue = sumUsd(delivered.map((o) => ({ amount: (o.collected ?? o.orderValue).toString(), currency: o.currency })), money.rates);
      const collected = revenue.usd ?? new Decimal(0);
      const spendMissing = encodeGap(g.spendFx);
      const moneyMissing = encodeGap([...revenue.missing, ...economicsFx], noEconomics);
      const either = !!spendMissing || !!moneyMissing;
      const truth = computeTruth({
        spend: g.spend,
        fxFee: fx,
        orders: g.list.length,
        confirmed: mature.filter((o) => CONFIRMED.has(o.status)).length,
        matureOrders: mature.length,
        shipments: shipped.length,
        delivered: delivered.length,
        returned: returned.length,
        collected,
        deliveryFees: new Decimal(p?.deliveryFee.toString() ?? 0).mul(shipped.length),
        returnFees: new Decimal(p?.returnFee.toString() ?? 0).mul(returned.length),
        cogsDelivered: new Decimal(p?.unitCost.toString() ?? 0).mul(delivered.length),
        overheadFactor: overhead,
      });
      const values = {
        // where a column cannot be null, the 0 beside a «missing» mark is a placeholder: every reader goes through src/core/truth-money.ts
        spendWithFee: spendMissing ? "0" : truth.spendWithFee.toDecimalPlaces(2).toString(),
        spendMissing,
        moneyMissing,
        orders: g.list.length,
        matureOrders: mature.length,
        confirmed: mature.filter((o) => CONFIRMED.has(o.status)).length,
        shipments: shipped.length,
        delivered: delivered.length,
        returned: returned.length,
        costPerConfirmed: spendMissing ? null : truth.costPerConfirmed?.toDecimalPlaces(4).toString() ?? null,
        confirmRate: truth.confirmRate?.toDecimalPlaces(6).toString() ?? null,
        deliveryRate: truth.deliveryRate?.toDecimalPlaces(6).toString() ?? null,
        returnRate: truth.returnRate?.toDecimalPlaces(6).toString() ?? null,
        netCollected: moneyMissing ? "0" : truth.netCollected.toDecimalPlaces(2).toString(),
        lossLimit: moneyMissing ? null : truth.lossLimit?.toDecimalPlaces(4).toString() ?? null,
        scalingCeiling: moneyMissing ? null : truth.scalingCeiling?.toDecimalPlaces(4).toString() ?? null,
        profitAfterCosts: either ? "0" : truth.profitAfterCosts.toDecimalPlaces(2).toString(),
        profitPerDelivered: either ? null : truth.profitPerDelivered?.toDecimalPlaces(4).toString() ?? null,
        trueRoas: either ? null : truth.trueRoas?.toDecimalPlaces(4).toString() ?? null,
      };
      const key = { level: g.level, objectId: g.id, date };
      await db.truthDaily.upsert({ where: { level_objectId_date: key }, create: { ...key, ...values }, update: values });
      written++;
    }
  }
  return { truthRows: written, days: dayKey(from) + "…" + dayKey(to) };
}
