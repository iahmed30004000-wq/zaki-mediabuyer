/**
 * «طابق الأرقام» — the gatherer (D348). Reads the numbers the Numbers screen already computes for a period and market (so the two can never disagree), the card's fee and each market's rule set, and hands them to `compareLine`.
 * Reads only; nothing is written. The period is the same one the Numbers screen reads (`d` = today · yesterday · 7d, or a custom `from`–`to`).
 */
import { Prisma } from "@prisma/client";
import { compareLine, foldAccounts, type AccountLine, type CompareLine, type SpendPart } from "@/core/reconcile";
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
  accounts: AccountLine[] | null;
  /** the clock of this read (a component never reads the clock while it draws) */
  nowMs: number;
}

/**
 * Per ad account, for [from, to] (Amman days): Meta's own total (the account-level rows the pull keeps) against what the site holds for the account (the finest level each day has, the part no ad explained included — `foldAccounts`). Every account the site knows
 * is a line, so an account the pull never reached for these days says so (state «missing»), not an absent one. An account Meta never listed to the site cannot be a line — the page says that too. `null` = the read itself failed (the page says so).
 */
export async function loadAccountCompare(from: string, to: string, market: string | null = null): Promise<AccountLine[] | null> {
  try {
    const [accounts, links] = await Promise.all([db.adAccount.findMany({ select: { metaId: true, name: true, market: true }, orderBy: { name: "asc" } }), getSetting("country.links").then(linksFrom)]);
    const listed = accounts.map((a) => ({ metaId: a.metaId, name: a.name, market: links.accounts[a.metaId] ?? a.market ?? null })).filter((a) => !market || a.market === market || a.market === null);
    if (listed.length === 0) return [];
    const rows = process.env.VITEST
      ? []
      : await db.$queryRaw<{ acct: string | null; day: Date; level: string; residual: boolean; currency: string | null; source: string; spend: Prisma.Decimal | null }[]>`
          WITH m AS (
            SELECT a."metaId" AS mid, ac."metaId" AS acct FROM "Ad" a JOIN "AdSet" s ON s.id = a."adSetId" JOIN "Campaign" c ON c.id = s."campaignId" JOIN "AdAccount" ac ON ac.id = c."accountId"
            UNION ALL SELECT s."metaId", ac."metaId" FROM "AdSet" s JOIN "Campaign" c ON c.id = s."campaignId" JOIN "AdAccount" ac ON ac.id = c."accountId"
            UNION ALL SELECT c."metaId", ac."metaId" FROM "Campaign" c JOIN "AdAccount" ac ON ac.id = c."accountId"
          )
          SELECT COALESCE(m.acct, CASE WHEN i."objectId" LIKE 'residual:%' THEN substr(i."objectId", 10) WHEN i.level = 'account' THEN i."objectId" END) AS acct,
                 i.date AS day, i.level, (i."objectId" LIKE 'residual:%') AS residual, i.currency, i.source, SUM(i.spend) AS spend
          FROM "InsightDaily" i LEFT JOIN m ON m.mid = i."objectId"
          WHERE i.date >= ${from}::date AND i.date <= ${to}::date AND i.level IN ('ad', 'adset', 'campaign', 'account')
          GROUP BY 1, 2, 3, 4, 5, 6`;
    const money = await spendConverter();
    return foldAccounts(
      listed,
      rows.flatMap((r) => (r.acct ? [{ acct: r.acct, day: r.day.toISOString().slice(0, 10), level: r.level as SpendPart["level"], residual: r.residual, usd: money.usd({ objectId: r.acct, spend: r.spend, currency: r.currency, source: r.source }).usd?.toNumber() ?? null }] : [])),
    );
  } catch {
    return null;
  }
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
  const accounts = data.demo ? [] : await loadAccountCompare(data.range.from, data.range.to, data.market);
  return { demo: data.demo, accounts, label: rangeLabel(data.range), from: data.range.from, to: data.range.to, market: data.market, fee, lines, total, missingRates: data.missingRates, spendGapDays: gaps, nowMs: now.getTime() };
}
