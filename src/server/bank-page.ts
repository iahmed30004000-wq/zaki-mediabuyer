/**
 * THE BANK PAGE's data (D338): the bank's videos as cards, the bars of how full each product is in each country, and the stored lifetime numbers. Reads the database only — no Google, no ads (the numbers per video are the stored copy
 * the last «حدّث الحالات» left in `bank.lives`; this page says when). Nothing is written here.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { loadBankView, type BankView } from "./bank-states";
import { drivePreviewUrl, driveViewUrl } from "@/core/video-board";
import { isBankStatus } from "@/core/bank-flow";
import { LEGACY_AR, STATUS_TONE, STATUS_WORD, costOf, isMaker, lifeKey, newestFirst, parseLives, type BankCard } from "@/core/bank-page";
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
  /** the clock of this read, for «قبل ساعتين» (read here, never while a component draws) */
  nowMs: number;
}

const driveOnly = (u: string | null): string | null => (u && /^https:\/\/drive\.google\.com\//.test(u) ? u : null);

export async function loadBankPage(now = new Date()): Promise<BankPageData> {
  const [rows, econ, aliases, livesRaw, view] = await Promise.all([
    db.videoBankItem.findMany({
      select: { id: true, vName: true, productCode: true, country: true, flowStatus: true, status: true, maker: true, videoNumber: true, dayTag: true, videoUrl: true, driveFileId: true },
      orderBy: { createdAt: "desc" },
      take: MAX_CARDS + 1,
    }),
    db.productEconomics.findMany({ select: { productCode: true, name: true } }),
    db.productAlias.findMany({ select: { productCode: true, alias: true } }),
    getSetting("bank.lives"),
    loadBankView(now).catch(() => ({ rows: [], noCountry: 0, cut: false, error: true }) as BankView),
  ]);
  const labels = productLabels(econ, aliases);
  const stored = parseLives(livesRaw);
  const cards: BankCard[] = rows.slice(0, MAX_CARDS).map((r) => {
    const status = isBankStatus(r.flowStatus) ? r.flowStatus : null;
    const n = numberOf(r.videoNumber);
    const life = n !== null && r.country ? stored.lives[lifeKey(r.productCode, n, r.country)] : undefined;
    return {
      id: r.id,
      number: r.videoNumber,
      name: r.vName,
      product: r.productCode,
      productName: nameOf(labels, r.productCode),
      country: r.country,
      day: r.dayTag,
      maker: isMaker(r.maker) ? r.maker : null,
      status,
      statusWord: status ? STATUS_WORD[status] : (LEGACY_AR[r.status] ?? "بالبنك"),
      tone: status ? STATUS_TONE[status] : "plain",
      previewUrl: r.driveFileId && /^[A-Za-z0-9_-]{10,80}$/.test(r.driveFileId) ? drivePreviewUrl(r.driveFileId) : null,
      openUrl: r.driveFileId && /^[A-Za-z0-9_-]{10,80}$/.test(r.driveFileId) ? driveViewUrl(r.driveFileId) : driveOnly(r.videoUrl),
      script: null,
      // after a refresh a video that never ran an ad is a counted 0; before any refresh nothing is known
      uses: life ? life.uses : stored.builtAt && n !== null && r.country ? 0 : null,
      orders: life ? life.orders : null,
      spendUsd: life ? life.spendUsd : null,
      costPerOrder: costOf(life),
    };
  });
  cards.sort(newestFirst);
  const products = [...new Set(cards.map((c) => c.product))].sort().map((code) => ({ code, name: nameOf(labels, code) }));
  const countries = [...new Set(cards.map((c) => c.country).filter((c): c is string => !!c))].sort();
  return { cards, cut: rows.length > MAX_CARDS, products, countries, view, livesAt: stored.builtAt, nowMs: now.getTime() };
}

/** The scripts of the cards on screen only (a script can be long: the page never reads the whole bank's). Customer data cannot be in one (the intake refuses it before it is stored). */
export async function scriptsOf(ids: readonly string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const rows = await db.videoBankItem.findMany({ where: { id: { in: [...ids] }, scriptText: { not: null } }, select: { id: true, scriptText: true }, take: ids.length });
  return Object.fromEntries(rows.flatMap((r) => (r.scriptText ? [[r.id, r.scriptText]] : [])));
}
