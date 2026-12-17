/**
 * THE BANK TABLE «البنك» (D270) — the worker's run and the readers of its stored copy. Reads: each country's sheet tab (read only, paged, capped, with a timeout), the ads' lifetime numbers (two queries, never per video).
 * Writes: ONE setting row, `bank.snapshot`. Nothing to the sheet, to Meta or to the bank's rows. A screen reads the stored copy; only this module reads Google.
 */
import { campaignMarket } from "@/core/markets";
import { countedFilter } from "./counted-orders";
import { db } from "./db";
import { getSetting } from "./settings";
import { spendConverter } from "./money";
import { driveFromEnv } from "@/adapters/drive";
import { SheetsError, readRowsPaged } from "@/adapters/sheets";
import { SHEETS_OFF_WORDS, sheetsOff } from "./sheets-switch";
import { refuseIfPrivate } from "@/core/refuse-private";
import {
  BANK_COUNTRIES,
  MAX_ROWS_PER_SHEET,
  adCountry,
  adVideo,
  afterTry,
  bankOf,
  buildBankTable,
  sheetVideos,
  snapshotOf,
  type AdRun,
  type BankCountry,
  type BankSnapshot,
  type SheetVideo,
} from "@/core/bank-table";
import { packVideos, unpackVideos, videoVerdicts, type StoredVideos } from "@/core/hub-results";

const isMarket = (m: string | null): boolean => m === "SY" || m === "JO";

/** at most this many ads are looked at in one run (a technical bound: a bigger account says so instead of reading it all) */
const MAX_ADS = 20_000;
const CHUNK = 2000;
/** Meta's statuses that mean the ad itself is over; anything else that is not ACTIVE only waits */
const ENDED = new Set(["PAUSED", "ARCHIVED", "DELETED", "DISAPPROVED"]);
export const REFRESH_MIN_GAP_MS = 10 * 60_000;

/** the stored copy with the hour it is read at (a screen shows «قبل ساعتين» from it; the clock is read here, not while a component draws) */
export async function readBankView(): Promise<{ snapshot: BankSnapshot; nowMs: number }> {
  return { snapshot: await readBankSnapshot(), nowMs: Date.now() };
}

/** the stored copy, for a screen or for Claude */
export async function readBankSnapshot(): Promise<BankSnapshot> {
  return snapshotOf(await getSetting("bank.snapshot"));
}

/**
 * The real orders the OMS attributed to each ad (named by the ad id or by the naming; not fake; the owner's «not counted» refusals left out), one grouped read per chunk. An ad with none is 0 only when the OMS names SOME ad among the ones asked about —
 * with no attributed order at all among them nothing is known, so every ad is «unknown» (never a zero that looks like a result).
 */
export async function realOrdersOf(adIds: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  // «unknown» is decided ONCE for the whole site (does the OMS name any ad at all?), not per batch: two batches of one account must not disagree
  const methods = ["ad_id", "naming"];
  if (adIds.length === 0 || !(await db.attributedOrder.findFirst({ where: { adId: { not: null }, isFake: false, method: { in: methods } }, select: { adId: true } }))) return out;
  // the owner's «not counted» list is read once, before the loop
  const counted = await countedFilter();
  for (let i = 0; i < adIds.length; i += CHUNK) {
    const rows = await db.attributedOrder.groupBy({ by: ["adId"], where: { adId: { in: adIds.slice(i, i + CHUNK) }, isFake: false, ...counted, method: { in: methods } }, _count: { _all: true } });
    for (const r of rows) if (r.adId) out.set(r.adId, r._count._all);
  }
  for (const id of adIds) if (!out.has(id)) out.set(id, 0);
  return out;
}

/** Every ad whose name carries `{PRODUCT}_V{nnn}`, as one run each: its whole life's spend (Meta's own, in dollars) and pixel purchases. A currency with no rate leaves that run's spend `null`, never zero. */
export async function loadAdRuns(): Promise<{ runs: AdRun[]; capped: boolean }> {
  const ads = await db.ad.findMany({
    where: { name: { contains: "_V", mode: "insensitive" } },
    select: { metaId: true, name: true, status: true, startTime: true, createdAt: true, adSetId: true, adSet: { select: { campaign: { select: { name: true, parsedMarket: true, account: { select: { market: true } } } } } } },
    orderBy: { id: "asc" },
    take: MAX_ADS + 1,
  });
  const capped = ads.length > MAX_ADS;
  const mine = ads.slice(0, MAX_ADS).filter((a) => adVideo(a.name));
  // a result nobody can use (every caller drops it): no spend and no order reads
  if (capped) return { runs: [], capped };
  const money = await spendConverter();
  const sums = new Map<string, { spend: number | null; purchases: number; first: number | null; last: number | null }>();
  for (let i = 0; i < mine.length; i += CHUNK) {
    const ids = mine.slice(i, i + CHUNK).map((a) => a.metaId);
    const rows = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: ids } }, _sum: { spend: true, purchases: true }, _min: { date: true }, _max: { date: true } });
    for (const r of rows) {
      const cur = sums.get(r.objectId) ?? { spend: 0, purchases: 0, first: null, last: null };
      const usd = money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
      cur.spend = usd === null || cur.spend === null ? null : cur.spend + usd.toNumber();
      cur.purchases += r._sum.purchases ?? 0;
      const lo = r._min?.date;
      const hi = r._max?.date;
      if (lo) cur.first = cur.first === null ? lo.getTime() : Math.min(cur.first, lo.getTime());
      if (hi) cur.last = cur.last === null ? hi.getTime() : Math.max(cur.last, hi.getTime());
      sums.set(r.objectId, cur);
    }
  }
  const real = await realOrdersOf(mine.map((a) => a.metaId));
  const runs: AdRun[] = [];
  for (const a of mine) {
    const v = adVideo(a.name)!;
    const s = sums.get(a.metaId);
    runs.push({ country: adCountry(a.name, a.adSet.campaign.name), inferred: !isMarket(campaignMarket(a.adSet.campaign.parsedMarket, a.adSet.campaign.account?.market ?? null)), product: v.product, number: v.number, active: a.status === "ACTIVE", ended: ENDED.has(a.status ?? ""), spendUsd: s ? s.spend : null, purchases: s ? s.purchases : null, realOrders: real.get(a.metaId) ?? null, adSetId: a.adSetId, adId: a.metaId, livedHours: s && s.first !== null && s.last !== null ? (Math.round((s.last - s.first) / 86_400_000) + 1) * 24 : null, at: (a.startTime ?? a.createdAt).getTime() });
  }
  return { runs, capped };
}

/** The sheets the owner typed, read one after the other. A sheet that fails, or that carries a customer's data, fails the whole try (the last good copy stays). */
async function loadSheets(): Promise<{ videos: SheetVideo[]; skipped: number } | { error: string }> {
  if (await sheetsOff()) return { error: SHEETS_OFF_WORDS };
  const s = bankOf(await getSetting("bank.table"));
  const o = driveFromEnv();
  const videos: SheetVideo[] = [];
  let skipped = 0;
  for (const country of BANK_COUNTRIES) {
    const ref = s.sheets[country];
    if (!ref) continue;
    if (!o) return { error: "جوجل مش مربوط" };
    try {
      const { rows, truncated } = await readRowsPaged(o, ref, MAX_ROWS_PER_SHEET);
      if (refuseIfPrivate(JSON.stringify(rows))) return { error: `شيت ${country === "SY" ? "سوريا" : "الأردن"} فيه بيانات زبون أو مفاتيح: ما بنقراه` };
      if (truncated) return { error: `شيت ${country === "SY" ? "سوريا" : "الأردن"} أكبر من الحد (${MAX_ROWS_PER_SHEET} صف)` };
      const got = sheetVideos(country as BankCountry, rows, s.columns);
      videos.push(...got.videos);
      skipped += got.skipped;
    } catch (e) {
      return { error: e instanceof SheetsError ? e.message : "ما قدرنا نقرا الشيت" };
    }
  }
  return { videos, skipped };
}

/** The stored copy with only the time of this try changed: said BEFORE the sheets are read, so a second tap or a worker run meeting it sees a try is on its way. */
async function claimTry(prev: BankSnapshot, now: Date): Promise<void> {
  const claimed = { ...prev, triedAt: now.toISOString() };
  await db.setting.upsert({ where: { key: "bank.snapshot" }, create: { key: "bank.snapshot", value: claimed as never, version: 1, updatedBy: null }, update: { value: claimed as never } });
}

/** One try: read, join, store. A failure keeps the last good table and stores the sentence. Returns the copy it stored. */
export async function buildBankSnapshot(now: Date): Promise<BankSnapshot> {
  const prev = await readBankSnapshot();
  // the version is read BEFORE the rule: a rule saved while the sheets are read can only make the label older than the rule used, never newer
  const ruleVersion = (await db.setting.findUnique({ where: { key: "bank.table" }, select: { version: true } }))?.version ?? null;
  const s = bankOf(await getSetting("bank.table"));
  let next: BankSnapshot;
  try {
    // nothing typed: no Google call and no query over the ads either; the table says the sheet is missing
    if (!BANK_COUNTRIES.some((c) => s.sheets[c])) {
      next = afterTry(prev, { table: buildBankTable([], [], s) }, now.toISOString());
      await storeVideoVerdictsSafe([], [], s, now, ruleVersion); // no sheet typed: no row, none left from a sheet the owner took away
    }
    else {
      await claimTry(prev, now);
      const sheet = await loadSheets();
      if ("error" in sheet) next = afterTry(prev, { error: sheet.error }, now.toISOString());
      else {
        // a product code on a sheet is only a code if the site knows it (a product of the owner's, or one an ad name carries): a first name or a number in that cell is left out and counted
        const { runs, capped } = await loadAdRuns();
        if (capped) next = afterTry(prev, { error: "حسابات الإعلانات أكبر من الحد: الجدول ما انبنى" }, now.toISOString());
        else {
          const known = new Set([...(await db.productEconomics.findMany({ select: { productCode: true } })).map((p) => p.productCode.toUpperCase()), ...runs.map((r) => r.product)]);
          // the Meta name's family is the product; a name whose family the site does not know falls back to the product column's code when THAT is known (so a sheet that worked before keeps working)
          const videos = sheet.videos
            .map((v) => (known.has(v.product) || !v.alt || !known.has(v.alt) ? v : { ...v, product: v.alt }))
            .filter((v) => known.has(v.product));
          const table = buildBankTable(videos, runs, s, sheet.skipped + (sheet.videos.length - videos.length));
          next = afterTry(prev, { table }, now.toISOString());
          // the rows the hub's second door reads: per country, from that country's own sheet and ads (a failed try above keeps the last copy as it was)
          await storeVideoVerdictsSafe(videos, runs, s, now, ruleVersion);
        }
      }
    }
  } catch {
    next = afterTry(prev, { error: "ما قدرنا نبني الجدول، جرّب كمان شوي" }, now.toISOString());
  }
  // one row, no version history: the numbers it holds are rebuilt from the sheet and the archive every few hours
  await db.setting.upsert({ where: { key: "bank.snapshot" }, create: { key: "bank.snapshot", value: next as never, version: 1, updatedBy: null }, update: { value: next as never } });
  return next;
}

/** «حدّث الآن»: at most one try every ten minutes (the owner's tap never turns into a Google loop). */
export async function refreshBankSnapshot(now: Date): Promise<{ ok: boolean; snapshot: BankSnapshot; waitedMin?: number }> {
  const prev = await readBankSnapshot();
  if (prev.triedAt && now.getTime() - Date.parse(prev.triedAt) < REFRESH_MIN_GAP_MS) return { ok: false, snapshot: prev, waitedMin: Math.max(1, Math.ceil((REFRESH_MIN_GAP_MS - (now.getTime() - Date.parse(prev.triedAt))) / 60_000)) };
  return { ok: true, snapshot: await buildBankSnapshot(now) };
}

/** the stored per-video copy, for the hub's door and for tests */
export async function readVideoVerdicts(): Promise<StoredVideos> {
  return unpackVideos(await getSetting("bank.videos"));
}

/** One row of the settings, rewritten whole: the rows of the owner's two sheets with their verdicts. A verdict that did not change keeps the day it was first seen. */
async function storeVideoVerdictsSafe(...a: Parameters<typeof storeVideoVerdicts>): Promise<void> {
  // the hub's copy is a second output: if its write fails the table above is still good and is not reported as failed
  try {
    await storeVideoVerdicts(...a);
  } catch (e) {
    console.warn("bank.videos not written", e instanceof Error ? e.name : "error");
  }
}

async function storeVideoVerdicts(videos: readonly SheetVideo[], runs: readonly AdRun[], s: ReturnType<typeof bankOf>, now: Date, ruleVersion: number | null): Promise<void> {
  const prev = await readVideoVerdicts();
  const next: StoredVideos = { builtAt: now.toISOString(), ruleVersion, rows: videoVerdicts(videos, runs, s, prev, now) };
  await db.setting.upsert({ where: { key: "bank.videos" }, create: { key: "bank.videos", value: packVideos(next) as never, version: 1, updatedBy: null }, update: { value: packVideos(next) as never } });
}
