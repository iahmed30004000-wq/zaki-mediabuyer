/**
 * «طابق الأرقام» — the gatherer (D348). Reads the numbers the Numbers screen already computes for a period and market (so the two can never disagree), the card's fee and each market's rule set, and hands them to `compareLine`.
 * Reads only; nothing is written. The period is the same one the Numbers screen reads (`d` = today · yesterday · 7d, or a custom `from`–`to`).
 */
import { Prisma } from "@prisma/client";
import { accountLine, compareLine, type AccountLine, type CompareLine } from "@/core/reconcile";
import { linksFrom } from "@/core/market-link";
import { db } from "./db";
import { spendConverter } from "./money";
import { rulesForMarket } from "@/core/country-rules";
import { readRules } from "@/core/rules-v2";
import { rangeLabel } from "@/core/dates";
import { loadNumbers, type NumbersQuery } from "@/lib/numbers-view";
import { loadCountryOverrides } from "./country-rules";
import { getSetting } from "./settings";

export interface CompareData {
  demo: boolean;
  /** the period said in words, to be written above the table */
  label: string;
  from: string;
  to: string;
  market: string | null;
  fee: number;
  lines: CompareLine[];
  total: CompareLine | null;
  missingRates: string[];
  spendGapDays: string[];
  /** every ad account the site knows, the site's spend against Meta's own total for the same days */
  accounts: AccountLine[];
  /** the clock of this read (a component never reads the clock while it draws) */
  nowMs: number;
}

/**
 * Per ad account, for [from, to] (Amman days): Meta's own total (the account-level rows the pull keeps) against what the site holds for the account (its ads' rows and the part no ad explained). Every account the site knows is a line, so an account the
 * pull never reached for these days is a line that says so (state «missing»), not an absent one. An account Meta itself never listed to the site cannot be a line — the page says that too.
 */
export async function loadAccountCompare(from: string, to: string): Promise<AccountLine[]> {
  const [accounts, links] = await Promise.all([db.adAccount.findMany({ select: { metaId: true, name: true, market: true, currency: true }, orderBy: { name: "asc" } }), getSetting("country.links").then(linksFrom)]);
  if (accounts.length === 0) return [];
  const rows = process.env.VITEST
    ? []
    : await db.$queryRaw<{ acct: string; level: string; currency: string | null; source: string; spend: Prisma.Decimal | null }[]>`
        WITH ad_acct AS (
          SELECT a."metaId" AS mid, ac."metaId" AS acct FROM "Ad" a JOIN "AdSet" s ON s.id = a."adSetId" JOIN "Campaign" c ON c.id = s."campaignId" JOIN "AdAccount" ac ON ac.id = c."accountId"
        )
        SELECT COALESCE(aa.acct, CASE WHEN i."objectId" LIKE 'residual:%' THEN substr(i."objectId", 10) ELSE i."objectId" END) AS acct, i.level, i.currency, i.source, SUM(i.spend) AS spend
        FROM "InsightDaily" i LEFT JOIN ad_acct aa ON aa.mid = i."objectId"
        WHERE i.date >= ${from}::date AND i.date <= ${to}::date AND i.level IN ('ad', 'account')
        GROUP BY 1, 2, 3, 4`;
  const money = await spendConverter();
  const meta = new Map<string, number | null>();
  const site = new Map<string, number | null>();
  const unknownRate = new Set<string>();
  for (const r of rows) {
    const usd = money.usd({ objectId: r.acct, spend: r.spend, currency: r.currency, source: r.source }).usd;
    if (usd === null) unknownRate.add(r.acct);
    const into = r.level === "account" ? meta : site;
    into.set(r.acct, usd === null || into.get(r.acct) === null ? null : (into.get(r.acct) ?? 0) + usd.toNumber());
  }
  return accounts.map((a) => accountLine({ metaId: a.metaId, name: a.name, market: links.accounts[a.metaId] ?? a.market ?? null, meta: unknownRate.has(a.metaId) ? null : (meta.get(a.metaId) ?? 0), site: unknownRate.has(a.metaId) ? null : (site.get(a.metaId) ?? 0), missingRate: unknownRate.has(a.metaId) }));
}

export async function loadReconcile(q: NumbersQuery, now = new Date()): Promise<CompareData> {
  const [data, feeRaw, base, overrides] = await Promise.all([loadNumbers({ ...q, noPrev: true }, now), getSetting("economics.fx_fee"), getSetting("campaign.rules"), loadCountryOverrides()]);
  const fee = Number.isFinite(Number(feeRaw)) ? Number(feeRaw) : 0;
  const rules = readRules(base);
  const gaps = data.spendGapDays ?? [];
  const lines = data.products.map((p) => {
    const r = rulesForMarket(rules, overrides, p.market ?? null);
    return compareLine({ key: p.key ?? p.code, name: p.name, market: p.market ?? null, set: p.current, fee, factor: r.realCostFactor, basis: r.numberBasis, missingRates: data.missingRates });
  });
  const r = rulesForMarket(rules, overrides, data.market);
  const total = data.products.length ? compareLine({ key: "total", name: "المجموع", market: data.market, set: data.totals.current, fee, factor: r.realCostFactor, basis: r.numberBasis, missingRates: data.missingRates }) : null;
  const accounts = data.demo ? [] : await loadAccountCompare(data.range.from, data.range.to).catch(() => []);
  return { demo: data.demo, accounts, label: rangeLabel(data.range), from: data.range.from, to: data.range.to, market: data.market, fee, lines, total, missingRates: data.missingRates, spendGapDays: gaps, nowMs: now.getTime() };
}
