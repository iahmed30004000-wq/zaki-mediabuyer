/**
 * meta.sync — accounts, structure and daily ad insights into the archive (spec 13.6 meta.intraday / meta.final).
 * Idempotent: every write is an upsert on Meta's id (structure) or (level, object, date) (numbers), so pulling the
 * same day again replaces it and never duplicates. Names are parsed on the way in; a campaign whose name cannot be
 * read is kept with namingOk=false («بدها تسمية») and its product found through the aliases when possible.
 */
import { db } from "@/server/db";
import { decryptSecrets } from "@/server/crypto";
import { getSetting } from "@/server/settings";
import { parseAdName, parseAdSetName, parseCampaignName, productFromLegacyName, productFromNames, type ProductAlias } from "@/core/naming";
import { productFromFamily, type CatalogProduct } from "@/core/product-family";
import { MetaClient } from "@/meta/client";
import { readAccount, readAccounts, readAdSets, readAds, readCampaigns, readInsights, toInsightRow, type RawInsight } from "@/meta/read";
import { computeTruthDays, TRUTH_REBUILD_DAYS } from "@/jobs/truth";
import { countriesOfTargeting, marketOfAccount } from "@/core/account-market";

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
    for (const c of await readCampaigns(client, metaId)) {
      const name = String(c.name);
      const parsed = parseCampaignName(name);
      const legacy = parsed ? null : productFromLegacyName(name, products);
      const data = {
        accountId: account.id,
        name,
        status: String(c.effective_status),
        objective: (c.objective as string) ?? null,
        parsedMarket: parsed?.market ?? confirmed.get(String(c.id)) ?? null,
        productCode: parsed?.productCode ?? legacy?.code ?? null,
        parsedObjective: parsed?.objective ?? null,
        stage: parsed?.stage ?? null,
        namingOk: !!parsed,
        productVia: parsed ? "name" : legacy ? "alias" : "none",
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
      const data = { campaignId, name: String(s.name), status: String(s.effective_status), audienceCode: p?.audience ?? null, pageCode: p?.pageCode ?? null, conceptId: p?.conceptId ?? null, optimizationGoal: (s.optimization_goal as string) ?? null, dailyBudget: money(s.daily_budget), learningStage: learning };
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

/** Daily ad insights for [since, until] of every account (yesterday + the last 7 days at 3:00 is meta.final). */
export async function syncInsights(client: MetaClient, since: string, until: string) {
  const window = await getSetting("attribution.window");
  let rows = 0;
  const failed: AccountFailure[] = [];
  /** D198: every day this pull wrote a row for — the truth of those days is worked out right after, not at some later hour's window */
  const dates = new Set<string>();
  for (const account of await db.adAccount.findMany({ orderBy: { metaId: "asc" } })) {
    try {
      const done = await syncAccountInsights(client, account, since, until, window);
      rows += done.rows;
      for (const d of done.dates) dates.add(d);
    } catch (e) {
      failed.push(failureOf(account.metaId, "insights", e));
    }
  }
  return { rows, failed, dates: [...dates].sort() };
}

async function syncAccountInsights(client: MetaClient, account: { id?: string; metaId: string; currency: string }, since: string, until: string, window: string): Promise<{ rows: number; dates: string[] }> {
  let rows = 0;
  const dates = new Set<string>();
  const raws = (await readInsights(client, account.metaId, since, until, window)).filter((r) => r.ad_id);
  // D198: an ad that spent money but that the structure read never gave us is written from the insight's own names, so its spend has a place (and a product, through the names) and is not left out of the product's total
  await ensureStructureOf(account.metaId, raws);
  for (const raw of raws) {
    const r = toInsightRow(raw, window);
    const { level, objectId, date, ...numbers } = r;
    // Meta answers in the account's own currency: it is written on the row, and converted where it is added up (v6 · P11)
    const values = { ...numbers, currency: account.currency };
    const key = { level, objectId, date: new Date(`${date}T00:00:00Z`) };
    await db.insightDaily.upsert({ where: { level_objectId_date: key }, create: { ...key, ...values }, update: values });
    rows++;
    dates.add(date);
  }
  return { rows, dates: [...dates] };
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
    } else if (fam) unresolved.push({ name: c.name, family: fam.family, market: fam.market, candidates: fam.candidates, why: fam.why });
  }
  return { linked, viaFamily, unresolved };
}

/** A campaign whose product the family match could not settle: what its name says, and the codes that might be it (for the owner to confirm). */
export interface UnlinkedCampaign {
  name: string;
  family: string;
  market: string | null;
  candidates: string[];
  why: string;
}

export async function syncMeta(opts: { since: string; until: string; fetch?: typeof fetch; /** a stand-in for the truth of the days (tests) */ truth?: (from: Date, to: Date) => Promise<{ truthRows: number }> }) {
  const token = await metaToken();
  if (!token) return { skipped: "no Meta token yet (P0.4)" };
  const client = new MetaClient({
    token,
    fetch: opts.fetch,
    onUsage: (pct) => void db.apiUsage.create({ data: { scope: "meta", callCount: Math.round(pct), cpuTime: 0, totalTime: 0 } }).catch(() => {}),
  });
  const structure = await syncStructure(client);
  const insights = await syncInsights(client, opts.since, opts.until);
  const relinked = await relinkProducts().catch(() => ({ linked: 0, viaFamily: 0, unresolved: [] as UnlinkedCampaign[] }));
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
  return { ...structureCounts, ...insightCounts, linked: relinked.linked, ...(relinked.viaFamily ? { viaFamily: relinked.viaFamily } : {}), ...(relinkTruth ? { relinkTruth } : {}), ...(relinked.unresolved.length ? { unlinked: relinked.unresolved.slice(0, 30), unlinkedCount: relinked.unresolved.length } : {}), ...(truth ? { truth } : {}), ...(failed.length ? { failed } : {}), usage: client.usage };
}
