/**
 * meta.sync — accounts, structure and daily ad insights into the archive (spec 13.6 meta.intraday / meta.final).
 * Idempotent: every write is an upsert on Meta's id (structure) or (level, object, date) (numbers), so pulling the
 * same day again replaces it and never duplicates. Names are parsed on the way in; a campaign whose name cannot be
 * read is kept with namingOk=false («بدها تسمية») and its product found through the aliases when possible.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { decryptSecrets } from "@/server/crypto";
import { getSetting } from "@/server/settings";
import { parseAdName, parseAdSetName, parseCampaignName, productFromLegacyName, productFromNames, type ProductAlias } from "@/core/naming";
import { productFromFamily, type CatalogProduct } from "@/core/product-family";
import { MetaApiError, MetaClient, UsageTooHigh } from "@/meta/client";
import { readAccount, readAccountDays, readAccounts, readAdSets, readAds, readCampaigns, readInsights, toInsightRow, type RawInsight } from "@/meta/read";
import { addRange, gapsOf, readCoverage, type Range } from "@/core/coverage";
import { addDays, eachDay } from "@/core/dates";
import { computeTruthDays, TRUTH_REBUILD_DAYS } from "@/jobs/truth";
import { relinkCampaigns } from "@/server/market-links";
import { parseOwnerProducts } from "@/core/owner-product";
import { countriesOfTargeting, marketOfAccount, targetedCountries } from "@/core/account-market";

const money = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v) / 100); // Meta budgets are in cents

async function aliases(): Promise<ProductAlias[]> {
  const rows = await db.productAlias.findMany();
  const products = await db.productEconomics.findMany();
  return products.map((p) => ({ code: p.productCode, name: p.name, aliases: rows.filter((r) => r.productCode === p.productCode).map((r) => r.alias) }));
}

/** The System User token: META_SYSTEM_USER_TOKEN, or the newest active encrypted connection. Never logged. */
export async function metaToken(): Promise<string | null> {
  if (process.env.META_SYSTEM_USER_TOKEN?.trim()) return process.env.META_SYSTEM_USER_TOKEN.trim();
  const c = await db.metaConnection.findFirst({ where: { status: "active" }, orderBy: { createdAt: "desc" } });
  return decryptSecrets<{ token: string }>(c?.tokenEnc)?.token ?? null;
}

/** An account that could not be read: its id and Meta's own short sentence (never a token — the client scrubs it). The other accounts go on. */
export interface AccountFailure {
  account: string;
  step: "structure" | "insights";
  error: string;
}
const failureOf = (account: string, step: AccountFailure["step"], e: unknown): AccountFailure => ({ account, step, error: (e instanceof Error ? e.message : String(e)).slice(0, 160) });

export async function syncStructure(client: MetaClient) {
  const products = await aliases();
  let campaigns = 0, adsets = 0, ads = 0;
  const failed: AccountFailure[] = [];
  const listed = await readAccounts(client);
  // D198: an account the owner added by hand (it is reached with the token but not listed by `me/adaccounts`) is read by its id; one that cannot be read is named, the others go on
  const extra = (await getSetting("meta.extra_accounts").catch(() => [] as string[])).filter((id) => !listed.some((a) => String(a.id) === id));
  for (const id of extra) {
    try {
      const one = await readAccount(client, id);
      if (String(one.id) !== id) throw new Error("Meta ما رجّع هالحساب");
      listed.push(one);
    } catch (e) {
      failed.push(failureOf(id, "structure", e));
    }
  }
  for (const a of listed) {
    const metaId = String(a.id);
    // one account that Meta refuses (a rate limit, a revoked page, a closed account) must not stop the others, nor the insights that come after
    try {
      await syncAccountStructure(client, a, products, (n) => { campaigns += n.campaigns; adsets += n.adsets; ads += n.ads; });
    } catch (e) {
      failed.push(failureOf(metaId, "structure", e));
    }
  }
  // D218: the campaigns the names do not place are placed by the owner's links and by what their ad sets say (a failure here never fails the sync: the next one tries again)
  await relinkCampaigns().catch(() => undefined);
  return { campaigns, adsets, ads, failed };
}

async function syncAccountStructure(client: MetaClient, a: Awaited<ReturnType<typeof readAccounts>>[number], products: ProductAlias[], count: (n: { campaigns: number; adsets: number; ads: number }) => void) {
  let campaigns = 0, adsets = 0, ads = 0;
  {
    const metaId = String(a.id);
    const account = await db.adAccount.upsert({
      where: { metaId },
      create: { metaId, name: String(a.name), currency: String(a.currency), timezone: String(a.timezone_name), status: String(a.account_status), spendCapMeta: money(a.spend_cap) },
      update: { name: String(a.name), currency: String(a.currency), timezone: String(a.timezone_name), status: String(a.account_status), spendCapMeta: money(a.spend_cap) },
    });
    const byMetaCampaign = new Map<string, string>();
    const campaignMarkets: (string | null)[] = [];
    // T11 · D188: a market the owner confirmed stays while the name still says none (a name that says one wins)
    const confirmed = new Map((await db.campaign.findMany({ where: { accountId: account.id, marketConfirmed: { not: null } }, select: { metaId: true, marketConfirmed: true } })).map((r) => [r.metaId, r.marketConfirmed]));
    // D368: a product the owner chose by hand («حدّد المنتج») stays while the name says none (a name that says one wins)
    const ownerProducts = parseOwnerProducts(await getSetting("campaign.products").catch(() => null));
    for (const c of await readCampaigns(client, metaId)) {
      const name = String(c.name);
      const parsed = parseCampaignName(name);
      const legacy = parsed ? null : productFromLegacyName(name, products);
      const data = {
        accountId: account.id,
        name,
        status: String(c.effective_status),
        objective: (c.objective as string) ?? null,
        // D218: a market from the name or the owner's confirmation is written here; one the linker found (prefix, account, token, page, geo) is left to it — a sync never wipes it
        ...(parsed?.market ? { parsedMarket: parsed.market, marketVia: "name" } : confirmed.get(String(c.id)) ? { parsedMarket: confirmed.get(String(c.id)), marketVia: "confirmed" } : {}),
        productCode: parsed?.productCode ?? ownerProducts[String(c.id)] ?? legacy?.code ?? null,
        parsedObjective: parsed?.objective ?? null,
        stage: parsed?.stage ?? null,
        namingOk: !!parsed,
        productVia: parsed ? "name" : ownerProducts[String(c.id)] ? "owner" : legacy ? "alias" : "none",
        budgetType: c.daily_budget || c.lifetime_budget ? "CBO" : "ABO",
        dailyBudget: money(c.daily_budget),
        bidStrategy: (c.bid_strategy as string) ?? null,
        spendCap: money(c.spend_cap),
      };
      const row = await db.campaign.upsert({ where: { metaId: String(c.id) }, create: { metaId: String(c.id), ...data }, update: data });
      byMetaCampaign.set(String(c.id), row.id);
      campaignMarkets.push(parsed?.market ?? null);
      campaigns++;
    }
    const byMetaAdSet = new Map<string, string>();
    /** the countries each ad set targets, and the market each campaign's name says — what places the account in a market */
    const geo: string[][] = [];
    for (const s of await readAdSets(client, metaId)) {
      const campaignId = byMetaCampaign.get(String(s.campaign_id));
      if (!campaignId) continue;
      geo.push(countriesOfTargeting(s.targeting));
      const p = parseAdSetName(String(s.name));
      const learning = (s.learning_stage_info as { status?: string } | undefined)?.status ?? null;
      const data = { campaignId, name: String(s.name), status: String(s.effective_status), audienceCode: p?.audience ?? null, pageCode: p?.pageCode ?? null, conceptId: p?.conceptId ?? null, countries: targetedCountries(s.targeting), optimizationGoal: (s.optimization_goal as string) ?? null, dailyBudget: money(s.daily_budget), learningStage: learning };
      const row = await db.adSet.upsert({ where: { metaId: String(s.id) }, create: { metaId: String(s.id), ...data }, update: data });
      byMetaAdSet.set(String(s.id), row.id);
      adsets++;
    }
    for (const ad of await readAds(client, metaId)) {
      const adSetId = byMetaAdSet.get(String(ad.adset_id));
      if (!adSetId) continue;
      const p = parseAdName(String(ad.name));
      const data = { adSetId, name: String(ad.name), status: String(ad.effective_status), creativeCode: p?.creativeCode ?? null, hookCode: p?.hookCode ?? null, angleCode: p?.angleCode ?? null, lpCode: p?.lpCode ?? null };
      const rejected = ad.effective_status === "DISAPPROVED";
      await db.ad.upsert({ where: { metaId: String(ad.id) }, create: { metaId: String(ad.id), ...data, reviewStatus: rejected ? "DISAPPROVED" : null }, update: { ...data, reviewStatus: rejected ? "DISAPPROVED" : null } });
      if (rejected && !(await db.reviewIssue.findFirst({ where: { adMetaId: String(ad.id), status: "open" } }))) {
        // the rejection is kept with Meta's own words; the appeal draft is written by the safety job (account-safety)
        const fb = (ad.ad_review_feedback as { global?: Record<string, string> } | undefined)?.global ?? {};
        await db.reviewIssue.create({ data: { adMetaId: String(ad.id), adName: String(ad.name), accountMetaId: metaId, feedback: fb } });
      }
      ads++;
    }
    await placeAccount(account.id, account.market, geo, campaignMarkets);
  }
  count({ campaigns, adsets, ads });
}

/** D198: an account with no market is given the one its ad sets target (else its campaign names say); one the owner set, or a mixed one, is left as it is. */
async function placeAccount(accountId: string, current: string | null, geo: readonly (readonly string[])[], names: readonly (string | null)[]) {
  if (current) return;
  const found = marketOfAccount({ geo, names });
  if (found.market) await db.adAccount.update({ where: { id: accountId }, data: { market: found.market } });
}

/** The days an account's pull is cut into: a read of two months of ads in one call is more than Meta answers for a big account (it says «reduce the amount of data»), so it is asked a week at a time. */
const CHUNK_DAYS = 7;
const RETRIES = 2;
const PAUSE_MS = 300;

/** Meta says the answer is too big or took too long — the same days asked in smaller pieces may work. */
function tooMuch(e: unknown): boolean {
  if (e instanceof MetaApiError) return e.meta.code === 1 || e.status >= 500 || /reduce the amount of data/i.test(e.meta.message ?? "");
  return e instanceof Error && /timeout|aborted|timed out/i.test(`${e.name} ${e.message}`);
}

function windowsOf(since: string, until: string, size: number): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let from = since; from <= until; from = addDays(from, size)) out.push({ from, to: addDays(from, size - 1) < until ? addDays(from, size - 1) : until });
  return out;
}

/** The page sizes tried for ONE day that Meta still calls «too much»: a smaller page is a smaller answer (Graph API paging `limit`). */
const LIMITS = [200, 100, 50, 25];

export interface InsightOpts {
  pause?: (ms: number) => Promise<void>;
  /** D204: skip the days an account was already really pulled for (the coverage book) — the rebuild's next attempt goes on from where the last one stopped, never from the start */
  resume?: boolean;
}

/** Daily ad insights for [since, until] of every account (yesterday + the last 7 days at 3:00 is meta.final). */
export async function syncInsights(client: MetaClient, since: string, until: string, opts: InsightOpts = {}) {
  const window = await getSetting("attribution.window");
  let rows = 0;
  const failed: AccountFailure[] = [];
  /** D198: every day this pull wrote a row for — the truth of those days is worked out right after, not at some later hour's window */
  const dates = new Set<string>();
  /** D202: how each account's ad rows compare with Meta's own total of each day */
  const reconcile: AccountReconcile[] = [];
  const book = opts.resume ? readCoverage(await getSetting("meta.coverage").catch(() => ({}))) : {};
  for (const account of await db.adAccount.findMany({ orderBy: { metaId: "asc" } })) {
    try {
      const done = await syncAccountInsights(client, account, since, until, window, opts.pause ?? ((ms) => new Promise((r) => setTimeout(r, ms))), book[account.metaId] ?? []);
      rows += done.rows;
      for (const d of done.dates) dates.add(d);
      reconcile.push(done.reconcile);
      if (done.failedRanges.length) failed.push({ account: account.metaId, step: "insights", error: `ما انسحبت أيام ${done.failedRanges.map((r) => (r.from === r.to ? r.from : `${r.from}…${r.to}`)).join("، ")}: ${done.firstError}`.slice(0, 400) });
    } catch (e) {
      failed.push({ account: account.metaId, step: "insights", error: (e instanceof Error ? e.message : String(e)).slice(0, 400) });
    }
  }
  await rememberOutcome(reconcile, failed).catch(() => undefined);
  return { rows, failed, dates: [...dates].sort(), reconcile };
}

/** D202: the pulled days of an account are kept the moment they are in (the numbers say «ناقص» for a day an account was never pulled for). Never stops a pull. */
async function rememberCoverage(pulled: Record<string, Range[]>): Promise<void> {
  if (!Object.values(pulled).some((r) => r.length)) return;
  const keepFrom = addDays(new Date().toISOString().slice(0, 10), -120);
  // a plain read-and-write of the one row (no version, no audit line: it moves with every pull) — only the worker writes it
  const row = await db.setting.findUnique({ where: { key: "meta.coverage" } });
  let book = readCoverage(row?.value);
  for (const [act, ranges] of Object.entries(pulled)) for (const r of ranges) book = addRange(book, act, r.from, r.to, keepFrom);
  const value = book as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "meta.coverage" }, create: { key: "meta.coverage", value }, update: { value } });
}

/** D204: what the last pull of each account came to — the ad rows against Meta's own total, what no ad explained, and why anything failed (Meta's own sentence, the window). `/api/health` shows it to the owner; a failed task no longer loses it. */
async function rememberOutcome(reconcile: readonly AccountReconcile[], failed: readonly AccountFailure[]): Promise<void> {
  const row = await db.setting.findUnique({ where: { key: "meta.reconcile" } });
  const old = row?.value && typeof row.value === "object" && !Array.isArray(row.value) ? (row.value as Record<string, unknown>) : {};
  const at = new Date().toISOString();
  const next: Record<string, unknown> = { ...old };
  for (const r of reconcile) next[r.account] = { at, days: r.days, adRows: r.adRows, meta: r.meta, residual: r.residual, currency: r.currency, ...(r.error ? { error: r.error } : {}) };
  for (const f of failed) next[f.account] = { ...(next[f.account] as object | undefined), at, failed: f.error };
  const value = next as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: "meta.reconcile" }, create: { key: "meta.reconcile", value }, update: { value } });
}

export interface AccountReconcile {
  account: string;
  /** days compared · the sum of the ad rows · Meta's own total · what no ad row explained */
  days: number;
  adRows: number;
  meta: number;
  residual: number;
  currency: string;
  /** set when Meta's own total could not be read: the pull itself still stands */
  error?: string;
}

type PullAccount = { id?: string; metaId: string; currency: string };

async function syncAccountInsights(client: MetaClient, account: PullAccount, since: string, until: string, window: string, pause: (ms: number) => Promise<void>, have: readonly Range[] = []) {
  let rows = 0;
  const dates = new Set<string>();
  const ranges: Range[] = [];
  const failedRanges: Range[] = [];
  let firstError = "";
  const total: AccountReconcile = { account: account.metaId, days: 0, adRows: 0, meta: 0, residual: 0, currency: account.currency };
  // D204: only the days this account has not been pulled for (a fresh pull has none behind it: every day); the window starts at a week and gets SMALLER, for the rest of this account, each time Meta says it is too much
  const runs = gapsOf(have, since, until);
  let size = CHUNK_DAYS;
  let limitAt = 0;
  let waits = 0;
  while (runs.length) {
    const run = runs[0]!;
    const w = { from: run.from, to: addDays(run.from, size - 1) < run.to ? addDays(run.from, size - 1) : run.to };
    let raws: RawInsight[];
    try {
      raws = (await readInsights(client, account.metaId, w.from, w.to, window, RETRIES, LIMITS[limitAt])).filter((r) => r.ad_id);
    } catch (e) {
      if (e instanceof UsageTooHigh && waits < 5) {
        // Meta's own usage is near its limit: wait it out (a minute, up to five times), then ask for the same days again
        waits++;
        await pause(60_000);
        continue;
      }
      if (tooMuch(e) && w.from < w.to) {
        size = Math.max(1, Math.floor(size / 2));
        continue;
      }
      if (tooMuch(e) && limitAt < LIMITS.length - 1) {
        // one day and still too much: a smaller page, for the days that follow too
        limitAt++;
        continue;
      }
      failedRanges.push(w);
      firstError ||= `${w.from === w.to ? w.from : `${w.from}…${w.to}`}: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`;
      // the days after this one are still pulled (the failed ones are said, and the next attempt asks only for them)
      run.from = addDays(w.to, 1);
      if (run.from > run.to) runs.shift();
      continue;
    }
    // D198: an ad that spent money but that the structure read never gave us is written from the insight's own names, so its spend has a place (and a product, through the names) and is not left out of the product's total
    await ensureStructureOf(account.metaId, raws);
    /** the spend of each day as the ad rows of THIS window add up */
    const adSum = new Map<string, number>();
    for (const raw of raws) {
      const r = toInsightRow(raw, window);
      const { level, objectId, date, ...numbers } = r;
      // Meta answers in the account's own currency: it is written on the row, and converted where it is added up (v6 · P11)
      const values = { ...numbers, currency: account.currency };
      const key = { level, objectId, date: new Date(`${date}T00:00:00Z`) };
      await db.insightDaily.upsert({ where: { level_objectId_date: key }, create: { ...key, ...values }, update: values });
      rows++;
      dates.add(date);
      adSum.set(date, (adSum.get(date) ?? 0) + Number(r.spend));
    }
    ranges.push(w);
    // D202: the window is compared with Meta's own total of each of its days, and D204: kept at once — a failure further on never loses it
    const part = await reconcileAccount(client, account, [w], adSum, window, dates);
    total.days += part.days;
    total.adRows += part.adRows;
    total.meta += part.meta;
    total.residual += part.residual;
    if (part.error) total.error ??= `${w.from}…${w.to}: ${part.error}`;
    // a window whose total Meta never gave is NOT covered: nobody knows whether the ad rows are all of it, and the next attempt asks for it again
    if (!part.error) await rememberCoverage({ [account.metaId]: [w] }).catch(() => undefined);
    run.from = addDays(w.to, 1);
    if (run.from > run.to) runs.shift();
    await pause(PAUSE_MS);
  }
  total.adRows = Math.round(total.adRows * 100) / 100;
  total.meta = Math.round(total.meta * 100) / 100;
  total.residual = Math.round(total.residual * 100) / 100;
  return { rows, dates: [...dates], ranges, failedRanges, firstError, reconcile: total };
}

const zeroRow = (window: string) => ({ impressions: 0, reach: 0, frequency: "0", linkClicks: 0, outboundClicks: 0, lpv: 0, purchases: 0, conversations: 0, video3s: 0, thruplays: 0, p25: 0, p50: 0, p75: 0, p95: 0, p100: 0, attributionSetting: window });

/**
 * D202: Meta's own total of each pulled day (`level=account`) against the sum of the ad rows. The total is kept as an `account` row (the evidence; nothing reads it as spend), and what the ad rows do not explain — an ad Meta did not
 * list, a deleted one — is kept as ONE ad row `residual:<account>` for that day, so the day adds up to what Meta says and the part nobody could place shows as «صرف بلا منتج», never as a smaller day.
 * A day the ad rows explain fully (to the cent and a half) has no such row. A failed read of the totals leaves the pull as it is and says so.
 */
async function reconcileAccount(client: MetaClient, account: PullAccount, ranges: readonly Range[], adSum: Map<string, number>, window: string, dates: Set<string>): Promise<AccountReconcile> {
  const out: AccountReconcile = { account: account.metaId, days: 0, adRows: 0, meta: 0, residual: 0, currency: account.currency };
  if (!ranges.length) return out;
  const from = ranges.map((r) => r.from).sort()[0]!;
  const to = ranges.map((r) => r.to).sort().at(-1)!;
  let totals: { date_start: string; spend?: string }[];
  try {
    totals = await readAccountDays(client, account.metaId, from, to, RETRIES);
  } catch (e) {
    out.error = (e instanceof Error ? e.message : String(e)).slice(0, 120);
    return out;
  }
  const metaByDay = new Map(totals.map((t) => [t.date_start, Number(t.spend ?? 0) || 0]));
  const residualId = `residual:${account.metaId}`;
  for (const r of ranges) {
    for (const day of eachDay(r.from, r.to)) {
      const meta = metaByDay.get(day) ?? 0;
      const ads = adSum.get(day) ?? 0;
      const gap = Math.round((meta - ads) * 100) / 100;
      const date = new Date(`${day}T00:00:00Z`);
      if (metaByDay.has(day)) {
        const key = { level: "account", objectId: account.metaId, date };
        const values = { spend: String(meta), currency: account.currency, ...zeroRow(window) };
        await db.insightDaily.upsert({ where: { level_objectId_date: key }, create: { ...key, ...values }, update: values });
      }
      const resKey = { level: "ad", objectId: residualId, date };
      if (gap >= 0.015) {
        const values = { spend: String(gap), currency: account.currency, ...zeroRow(window) };
        await db.insightDaily.upsert({ where: { level_objectId_date: resKey }, create: { ...resKey, ...values }, update: values });
        dates.add(day);
        out.residual += gap;
      } else {
        await db.insightDaily.deleteMany({ where: resKey });
      }
      out.days++;
      out.adRows += ads;
      out.meta += meta;
    }
  }
  out.adRows = Math.round(out.adRows * 100) / 100;
  out.meta = Math.round(out.meta * 100) / 100;
  out.residual = Math.round(out.residual * 100) / 100;
  return out;
}

/**
 * Writes the campaign, the ad set and the ad that an insight row names and the database does not have yet (`status: ARCHIVED` — Meta still reports spend for it, the structure read does not list it). Names are
 * parsed like the structure sync's; the product comes from the name, else from the aliases (campaign, then ad set, then ad name). Never touches a row that exists: the structure sync stays the truth for those.
 */
export async function ensureStructureOf(accountMetaId: string, raws: readonly RawInsight[]): Promise<{ campaigns: number; adsets: number; ads: number }> {
  const made = { campaigns: 0, adsets: 0, ads: 0 };
  const missing = [];
  for (const r of raws) if (r.ad_id && !(await db.ad.findUnique({ where: { metaId: String(r.ad_id) }, select: { id: true } }))) missing.push(r);
  if (!missing.length) return made;
  const account = await db.adAccount.findUnique({ where: { metaId: accountMetaId } });
  if (!account) return made;
  const products = await aliases();
  const seen = new Set<string>();
  for (const r of missing) {
    const adId = String(r.ad_id);
    if (seen.has(adId)) continue;
    seen.add(adId);
    if (!r.campaign_id || !r.adset_id) continue;
    let campaign = await db.campaign.findUnique({ where: { metaId: String(r.campaign_id) } });
    if (!campaign) {
      const name = String(r.campaign_name ?? `حملة ${r.campaign_id}`);
      const parsed = parseCampaignName(name);
      const found = parsed ? null : productFromNames([name, r.adset_name, r.ad_name], products);
      campaign = await db.campaign.create({
        data: { metaId: String(r.campaign_id), accountId: account.id, name, status: "ARCHIVED", parsedMarket: parsed?.market ?? null, productCode: parsed?.productCode ?? found?.code ?? null, parsedObjective: parsed?.objective ?? null, stage: parsed?.stage ?? null, namingOk: !!parsed, productVia: parsed ? "name" : found ? "alias" : "none" },
      });
      made.campaigns++;
    }
    let adSet = await db.adSet.findUnique({ where: { metaId: String(r.adset_id) } });
    if (!adSet) {
      const name = String(r.adset_name ?? `مجموعة ${r.adset_id}`);
      const p = parseAdSetName(name);
      adSet = await db.adSet.create({ data: { metaId: String(r.adset_id), campaignId: campaign.id, name, status: "ARCHIVED", audienceCode: p?.audience ?? null, pageCode: p?.pageCode ?? null, conceptId: p?.conceptId ?? null } });
      made.adsets++;
    }
    const name = String(r.ad_name ?? `إعلان ${adId}`);
    const p = parseAdName(name);
    await db.ad.create({ data: { metaId: adId, adSetId: adSet.id, name, status: "ARCHIVED", creativeCode: p?.creativeCode ?? null, hookCode: p?.hookCode ?? null, angleCode: p?.angleCode ?? null, lpCode: p?.lpCode ?? null } });
    made.ads++;
  }
  return made;
}

/**
 * D198: a campaign with no product yet takes it from the names under it — its own, its ad sets', its ads' — through the aliases (the longest alias found; the campaign's own name first). A campaign that has one is left alone
 * (whoever set it — the name, an alias, the owner — stays). Returns how many were linked.
 */
export async function relinkProducts(): Promise<{ linked: number; viaFamily: number; unresolved: UnlinkedCampaign[] }> {
  const products = await aliases();
  const open = await db.campaign.findMany({ where: { productCode: null } });
  if (!open.length) return { linked: 0, viaFamily: 0, unresolved: [] };
  // D200: the catalog the family match reads — only what the OMS itself sent (its codes, names and markets) and the owner's own aliases
  const economics = await db.productEconomics.findMany({ select: { productCode: true, name: true, market: true } });
  const catalog: CatalogProduct[] = economics.map((p) => ({ code: p.productCode, name: p.name, market: p.market, aliases: products.find((x) => x.code === p.productCode)?.aliases ?? [] }));
  // the names under each open campaign: its ad sets', and the ads' of those ad sets
  const adSets = await db.adSet.findMany({ where: { campaignId: { in: open.map((c) => c.id) } } });
  const ads = await db.ad.findMany({ where: { adSetId: { in: adSets.map((s) => s.id) } } });
  let linked = 0;
  let viaFamily = 0;
  const unresolved: UnlinkedCampaign[] = [];
  for (const c of open) {
    const sets = adSets.filter((s) => s.campaignId === c.id);
    const names = [c.name, ...sets.map((s) => s.name), ...sets.flatMap((s) => ads.filter((a) => a.adSetId === s.id).map((a) => a.name))];
    const found = productFromNames(names, products);
    if (found) {
      await db.campaign.update({ where: { id: c.id }, data: { productCode: found.code, productVia: "alias" } });
      linked++;
      continue;
    }
    const fam = productFromFamily(names, catalog);
    if (fam?.kind === "linked") {
      await db.campaign.update({ where: { id: c.id }, data: { productCode: fam.code, productVia: "family" } });
      linked++;
      viaFamily++;
    } else if (fam) unresolved.push({ id: c.metaId, name: c.name, family: fam.family, market: fam.market, candidates: fam.candidates, why: fam.why });
  }
  return { linked, viaFamily, unresolved };
}

/** A campaign whose product the family match could not settle: what its name says, and the codes that might be it (for the owner to confirm). */
export interface UnlinkedCampaign {
  /** the campaign's Meta id (the card that asks the owner is keyed by it) */
  id?: string;
  name: string;
  family: string;
  market: string | null;
  candidates: string[];
  why: string;
}

export async function syncMeta(opts: { since: string; until: string; /** D204: ask only for the days an account has not been pulled for */ resume?: boolean; fetch?: typeof fetch; /** a stand-in for the waits between pulls (tests) */ pause?: (ms: number) => Promise<void>; /** a stand-in for the truth of the days (tests) */ truth?: (from: Date, to: Date) => Promise<{ truthRows: number }> }) {
  const token = await metaToken();
  if (!token) return { skipped: "no Meta token yet (P0.4)" };
  const client = new MetaClient({
    token,
    fetch: opts.fetch,
    onUsage: (pct) => void db.apiUsage.create({ data: { scope: "meta", callCount: Math.round(pct), cpuTime: 0, totalTime: 0 } }).catch(() => {}),
  });
  const structure = await syncStructure(client);
  const insights = await syncInsights(client, opts.since, opts.until, { pause: opts.pause, resume: opts.resume });
  const relinked = await relinkProducts().catch(() => ({ linked: 0, viaFamily: 0, unresolved: [] as UnlinkedCampaign[] }));
  // D232: what the family match could not settle becomes a card for the owner (one tap links it); a failure here never fails the pull
  const picks = await import("@/server/product-pick").then((m) => m.askProductPicks(relinked.unresolved)).catch(() => 0);
  // D198: the days this pull wrote are worked out at once — before, a day pulled late (the final pull of the week, a backfill) stayed at the truth of the hour it was first computed (spend 0) until some later window happened to cover it
  let truth: { truthRows: number; days: number } | { error: string } | undefined;
  if (insights.dates.length) {
    const run = opts.truth ?? computeTruthDays;
    try {
      const from = new Date(`${insights.dates[0]}T00:00:00Z`);
      const to = new Date(`${insights.dates[insights.dates.length - 1]}T00:00:00Z`);
      const done = await run(from, to);
      truth = { truthRows: done.truthRows, days: insights.dates.length };
    } catch (e) {
      truth = { error: (e instanceof Error ? e.message : String(e)).slice(0, 160) };
    }
  }
  // D200: a campaign that has just got its product moves the spend of ITS old days onto that product, so the days behind it are worked out again (once per link, not on every pull)
  let relinkTruth: { truthRows: number; days: number } | { error: string } | undefined;
  if (relinked.linked > 0) {
    const run = opts.truth ?? computeTruthDays;
    try {
      const to = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
      const done = await run(new Date(to.getTime() - TRUTH_REBUILD_DAYS * 86_400_000), to);
      relinkTruth = { truthRows: done.truthRows, days: TRUTH_REBUILD_DAYS };
    } catch (e) {
      relinkTruth = { error: (e instanceof Error ? e.message : String(e)).slice(0, 160) };
    }
  }
  // the accounts that failed are said, never silent: the run's result names them so «ليش حساب ما انسحب» has an answer
  const failed = [...structure.failed, ...insights.failed];
  const { failed: _s, ...structureCounts } = structure;
  const { failed: _i, dates: _d, ...insightCounts } = insights;
  return { ...structureCounts, ...insightCounts, linked: relinked.linked, ...(picks ? { picksAsked: picks } : {}), ...(relinked.viaFamily ? { viaFamily: relinked.viaFamily } : {}), ...(relinkTruth ? { relinkTruth } : {}), ...(relinked.unresolved.length ? { unlinked: relinked.unresolved.slice(0, 30), unlinkedCount: relinked.unresolved.length } : {}), ...(truth ? { truth } : {}), ...(failed.length ? { failed } : {}), usage: client.usage };
}
