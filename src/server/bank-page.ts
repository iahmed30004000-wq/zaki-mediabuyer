/**
 * THE BANK PAGE's data (D338): the bank's videos as cards, the bars of how full each product is in each country, and the stored lifetime numbers. Reads the database only — no Google, no ads (the numbers per video are the stored copy
 * the last «حدّث الحالات» left in `bank.lives`; this page says when). Nothing is written here.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { loadBankView, type BankView } from "./bank-states";
import { drivePreviewUrl, driveViewUrl } from "@/core/video-board";
import { isBankStatus } from "@/core/bank-flow";
import { parseResultRules, resultOf, noSaleResultOf, isUnfair } from "@/core/ad-results";
import { LEGACY_AR, STATUS_TONE, STATUS_WORD, costOf, idKey, isMaker, lifeKey, liveVerdictOf, newestFirst, parseLives, runOf, tiredOf, type BankCard } from "@/core/bank-page";
import { bankOf } from "@/core/bank-table";
import { hooksAskedForBank, loadAdFacts, loadCreativeFacts, type AdFacts } from "./bank-ads";
import { numberOf } from "@/core/bank-states";
import { nameOf, productLabels } from "@/core/product-name";

/** a technical bound (a bigger bank says so instead of drawing half) */
export const MAX_CARDS = 3000;

export interface BankPageData {
  cards: BankCard[];
  /** more videos than the page draws: the newest are here */
  cut: boolean;
  products: { code: string; name: string }[];
  countries: string[];
  view: BankView;
  /** when the stored lifetimes were counted (ISO), or null = never */
  livesAt: string | null;
  /** what the last walk of the Drive folders saw, per product (null = never walked) */
  drive: { at: string; byProduct: Record<string, number>; more: boolean } | null;
  /** the Google Sheet of each country the owner typed (a link that opens it), for the button on the page */
  sheets: { country: string; url: string }[];
  /** the pages and ad sets the cards' latest ads sit in (for the filters) */
  pages: string[];
  adsets: string[];
  /** the owner's two cost limits (from `ads.results`) for the cost filter's bands */
  edges: { low: number | null; high: number | null };
  /** the clock of this read, for «قبل ساعتين» (read here, never while a component draws) */
  nowMs: number;
}

/** «id» or «id!tab» as the owner typed it → the link that opens the sheet (only a real-looking id becomes a link) */
export function sheetLinks(sheets: Record<string, string | null>): { country: string; url: string }[] {
  return Object.entries(sheets).flatMap(([country, ref]) => {
    const id = (ref ?? "").split("!")[0]!.trim();
    return /^[A-Za-z0-9_-]{20,100}$/.test(id) ? [{ country, url: `https://docs.google.com/spreadsheets/d/${id}/edit` }] : [];
  });
}

const driveOnly = (u: string | null): string | null => (u && /^https:\/\/drive\.google\.com\//.test(u) ? u : null);

export async function loadBankPage(now = new Date()): Promise<BankPageData> {
  const tableP = getSetting("bank.table").then((v) => bankOf(v));
  const factorP = tableP.then((t) => t.pixelFactor);
  const [rows, econ, aliases, livesRaw, view, facts, asked, table, driveRaw, viaCreative, resultsRaw] = await Promise.all([
    db.videoBankItem.findMany({
      select: { id: true, vName: true, productCode: true, country: true, flowStatus: true, status: true, maker: true, videoNumber: true, dayTag: true, videoUrl: true, driveFileId: true, metaVideoId: true },
      orderBy: { createdAt: "desc" },
      take: MAX_CARDS + 1,
    }),
    db.productEconomics.findMany({ select: { productCode: true, name: true } }),
    db.productAlias.findMany({ select: { productCode: true, alias: true } }),
    getSetting("bank.lives"),
    loadBankView(now).catch(() => ({ rows: [], noCountry: 0, cut: false, error: true }) as BankView),
    // the ads' side of each card: a failure leaves those parts «—», never the whole page
    factorP.then((f) => loadAdFacts(now, f)).catch(() => new Map<string, AdFacts>()),
    hooksAskedForBank().catch(() => new Set<string>()),
    tableP,
    getSetting("bank.finals.last").catch(() => null),
    loadCreativeFacts(now).catch(() => new Map<string, AdFacts>()),
    // a failed read is the page's failure (never a quiet «—» on every video with no word why)
    getSetting("ads.results"),
  ]);
  // the owner's limits (ناجح · فاشل · مظلوم) are the ads page's own: one place, one set of numbers
  const rules = parseResultRules(resultsRaw);
  const labels = productLabels(econ, aliases);
  const stored = parseLives(livesRaw);
  const cards: BankCard[] = rows.slice(0, MAX_CARDS).map((r) => {
    const status = isBankStatus(r.flowStatus) ? r.flowStatus : null;
    const n = numberOf(r.videoNumber);
    // D369: a final video of the Drive has no number: its life and its ads are joined through its creative, under its own id
    const numberless = r.videoNumber === null;
    const k = n !== null && r.country ? lifeKey(r.productCode, n, r.country) : numberless ? idKey(r.id) : null;
    const life = k ? stored.lives[k] : undefined;
    const ad = numberless ? viaCreative.get(r.id) : k ? facts.get(k) : undefined;
    const country = r.country ?? ad?.country ?? null;
    // a video no ad can be joined to (no number, no creative) is not guessed «never used»: its uses stay unknown
    const uses = life ? life.uses : stored.builtAt && ((n !== null && r.country) || (numberless && ad !== undefined)) ? 0 : null;
    // «uploaded» is known only when something says so; a video no ad can be joined to (no number) is not guessed «not uploaded»
    const uploaded = r.metaVideoId || status === "in_ad" || status === "success" || status === "wronged" || status === "failed" ? true : uses === null ? null : uses > 0;
    const trend = ad?.trend ?? [];
    return {
      id: r.id,
      number: r.videoNumber,
      name: r.vName,
      product: r.productCode,
      productName: nameOf(labels, r.productCode),
      country,
      day: r.dayTag,
      maker: isMaker(r.maker) ? r.maker : null,
      status,
      statusWord: status ? STATUS_WORD[status] : (LEGACY_AR[r.status] ?? "بالبنك"),
      tone: status ? STATUS_TONE[status] : "plain",
      previewUrl: r.driveFileId && /^[A-Za-z0-9_-]{10,80}$/.test(r.driveFileId) ? drivePreviewUrl(r.driveFileId) : null,
      openUrl: r.driveFileId && /^[A-Za-z0-9_-]{10,80}$/.test(r.driveFileId) ? driveViewUrl(r.driveFileId) : driveOnly(r.videoUrl),
      script: null,
      // after a refresh a video that never ran an ad is a counted 0; before any refresh nothing is known
      uses,
      orders: life ? life.orders : null,
      spendUsd: life ? life.spendUsd : null,
      costPerOrder: costOf(life),
      run: runOf(status, uses, uploaded),
      uploaded,
      hook: null,
      hooksAsked: asked.has(r.vName),
      adset: ad?.adset ?? null,
      page: ad?.page ?? null,
      firstRunDay: ad?.firstRunDay ?? null,
      trend,
      tired: tiredOf(trend),
      live: life ? liveVerdictOf(resultOf(costOf(life), rules) ?? noSaleResultOf(life.spendUsd, life.orders, rules), life.share === null || life.share === undefined || !life.spendUsd ? null : isUnfair(life.share, 100, rules)) : null,
    };
  });
  cards.sort(newestFirst);
  const products = [...new Set(cards.map((c) => c.product))].sort().map((code) => ({ code, name: nameOf(labels, code) }));
  const countries = [...new Set(cards.map((c) => c.country).filter((c): c is string => !!c))].sort();
  const pages = [...new Set(cards.map((c) => c.page).filter((x): x is string => !!x))].sort();
  const adsets = [...new Set(cards.map((c) => c.adset).filter((x): x is string => !!x))].sort().slice(0, 300);
  const d = driveRaw as { at?: unknown; byProduct?: unknown } | null;
  const drive = d && typeof d.at === "string" && d.byProduct && typeof d.byProduct === "object" ? { at: d.at, byProduct: Object.fromEntries(Object.entries(d.byProduct as Record<string, unknown>).filter(([, v]) => typeof v === "number" && Number.isFinite(v))) as Record<string, number>, more: (d as { more?: unknown }).more === true } : null;
  return { cards, drive, sheets: sheetLinks(table.sheets), edges: { low: rules.successBelow, high: rules.failAbove }, cut: rows.length > MAX_CARDS, products, countries, pages, adsets, view, livesAt: stored.builtAt, nowMs: now.getTime() };
}

/** The scripts of the cards on screen only (a script can be long: the page never reads the whole bank's). Customer data cannot be in one (the intake refuses it before it is stored). */
export async function scriptsOf(ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const rows = await db.videoBankItem.findMany({ where: { id: { in: [...ids] }, scriptText: { not: null } }, select: { id: true, scriptText: true }, take: ids.length });
  return Object.fromEntries(rows.flatMap((r) => (r.scriptText ? [[r.id, r.scriptText]] : [])));
}
