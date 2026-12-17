/**
 * rules.scale (spec 6.5, T5.2) — part of the NIGHT ROUND (v6 · P10): the facts of each active ad set, the ladder, and a `raise_step`
 * change set for each that passes. Every number comes from the owner's rules (`campaign.rules`): the cost he scales at, the days of proof,
 * the step, the hours between steps, the week's limit, whether stock blocks, the cap of the running products. At level 2 it executes on its
 * own inside the caps; at level 1 it waits for the owner; at level 0 it is only a suggestion (src/core/autonomy.ts). The same facts explain,
 * on the ladder screen, why a winner was NOT raised.
 *
 * Days are Amman days (R-14); only a change Meta counts as «significant» restarts the learning guard (a +20% step is not), so the cadence is
 * the owner's 48 hours, not 72 (R-18). An ad set whose budget lives on its campaign (CBO) is not on the ladder yet.
 */
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { getRules } from "@/server/rules";
import { propose } from "@/server/changes";
import { evaluateScale, scaleParamsFrom, type ScaleDecision, type ScaleFacts } from "@/core/scale";
import { isSignificant } from "@/core/changeset";
import { breakevenOf } from "@/core/rules-v2";
import { currencyGate, plannedDaily } from "@/core/rulebook";
import { mergeMissing, missingRateText, rowCurrency, toUsd } from "@/core/currency";
import { campaignMarket, productMarkets, type ProductConflict } from "@/core/markets";
import { loadRates } from "@/server/money";
import { addDays, ammanInstant, ammanKey, keyMs } from "@/core/dates";
import { groupAt, parseGroupRules } from "@/core/group-rules";
import { effectiveOfKey, ruleDef } from "@/core/rule-mode";
import { loadRuleModes, logShown, tellShown } from "@/server/rule-modes";
import { countedFilter } from "@/server/counted-orders";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const CONFIRMED = new Set(["confirmed", "shipped", "delivered", "returned"]);

export interface ScaleRow {
  adSetId: string;
  name: string;
  accountMetaId: string;
  facts: ScaleFacts;
  decision: ScaleDecision;
  /** the budget's currency when it is not dollars */
  unit?: string;
}

const keyOf = (d: Date) => d.toISOString().slice(0, 10);

export async function gatherScale(now = new Date()): Promise<ScaleRow[]> {
  const { rules } = await getRules();
  const p = scaleParamsFrom(rules);
  if (!p) return []; // the owner has not typed the cost, the step or the week's limit: the ladder stays silent
  const fee = Number(await getSetting("economics.fx_fee")) || 0;
  const todayKey = ammanKey(now);
  const weekAgoKey = addDays(todayKey, -7);
  const todayStart = ammanInstant(todayKey, "00:00") ?? now;
  const weekAgoStart = ammanInstant(weekAgoKey, "00:00") ?? new Date(now.getTime() - 7 * DAY);

  const adsets = await db.adSet.findMany({ where: { status: { not: "PAUSED" }, dailyBudget: { gt: 0 }, campaign: { productCode: { not: null }, status: { not: "PAUSED" } } }, include: { ads: true, campaign: { include: { account: true } } } });
  const live = adsets.filter((s) => !/PAUSED|ARCHIVED|DELETED/.test(s.status) && !/PAUSED|ARCHIVED|DELETED/.test(s.campaign.status));
  const freezes = await db.freeze.findMany({ where: { liftedAt: null, kind: { in: ["scale", "all"] }, OR: [{ until: null }, { until: { gt: now } }] } });
  const out: ScaleRow[] = [];

  // what the running products (every campaign that is not a new-product test) plan per day, across the accounts — each budget turned into dollars first (v6 · P11)
  const rates = await loadRates();
  const campaigns = await db.campaign.findMany({ include: { adsets: true, account: true } });
  const noRate: string[][] = [];
  const dollars = (v: unknown, currency: string): number | null => {
    if (!v) return null;
    const c = toUsd(String(v), currency, rates);
    if (c.usd === null) noRate.push([c.missing!]);
    return c.usd?.toNumber() ?? null;
  };
  const runningPlanned = plannedDaily(campaigns.filter((c) => c.stage !== "TEST").map((c) => {
    const currency = c.account?.currency ?? "USD";
    return { status: c.status, dailyBudget: dollars(c.dailyBudget, currency), adsets: c.adsets.map((s) => ({ status: s.status, dailyBudget: dollars(s.dailyBudget, currency) })) };
  }));
  const runningMissing = mergeMissing(...noRate);
  // codes the OMS says two different things about: their orders may be two products'
  const stored = await getSetting("oms.product_conflicts");
  const clashing = new Set((Array.isArray(stored) ? (stored as ProductConflict[]) : []).filter((c) => c.kind === "catalogue").map((c) => c.code));

  // a country whose group rules are switched on: its ad groups are raised (or not) by those rules (src/jobs/group-run.ts), never by this ladder as well
  const groupRules = parseGroupRules(await getSetting("group.rules"));
  // one reading of the owner's list for the whole run: every ad set is judged on the same one
  const counted = await countedFilter();
  for (const s of live) {
    if (groupAt(groupRules, todayKey, campaignMarket(s.campaign.parsedMarket, s.campaign.account.market)).enabled) continue;
    const product = s.campaign.productCode!;
    const breakeven = breakevenOf(rules, product);
    const adIds = s.ads.map((a) => a.metaId);
    const currency = s.campaign.account.currency;
    const read = await db.insightDaily.findMany({ where: { level: "ad", objectId: { in: adIds }, date: { gte: new Date(keyMs(weekAgoKey)), lt: new Date(keyMs(todayKey)) } }, select: { date: true, spend: true, currency: true, source: true } });
    const rowNoRate: string[][] = [];
    const insights = read.map((x) => {
      const c = toUsd(String(x.spend), rowCurrency(x, currency), rates);
      if (c.usd === null) rowNoRate.push([c.missing!]);
      return { date: x.date, spend: c.usd?.toNumber() ?? 0 };
    });
    const orders = await db.attributedOrder.findMany({ where: { adId: { in: adIds }, isFake: false, ...counted, createdAtOms: { gte: weekAgoStart, lt: todayStart } }, select: { createdAtOms: true, status: true, matureAt: true } });

    const daily: (number | null)[] = [];
    let confirmedMature = 0;
    for (let i = p.proofDays; i >= 1; i--) {
      const key = addDays(todayKey, -i);
      const spend = insights.filter((x) => keyOf(x.date) === key).reduce((n, x) => n + Number(x.spend), 0) * (1 + fee);
      const conf = orders.filter((o) => ammanKey(o.createdAtOms) === key && o.matureAt <= now && CONFIRMED.has(o.status)).length;
      confirmedMature += conf;
      daily.push(conf ? Math.round((spend / conf) * 100) / 100 : null);
    }
    const spend7 = insights.reduce((n, x) => n + Number(x.spend), 0) * (1 + fee);
    const mature7 = orders.filter((o) => o.matureAt <= now);
    const confirmRate = mature7.length ? mature7.filter((o) => CONFIRMED.has(o.status)).length / mature7.length : null;
    // a product seen in two markets is compared with its OWN market's confirm rate (v6 · P11)
    const market = campaignMarket(s.campaign.parsedMarket, s.campaign.account.market);
    const everyMarket = await db.attributedOrder.findMany({ where: { productCode: product, isFake: false, ...counted, createdAtOms: { gte: weekAgoStart, lt: todayStart }, matureAt: { lte: now } }, select: { status: true, market: true } });
    const split = productMarkets([...everyMarket.map((o) => ({ code: product, market: o.market })), ...campaigns.filter((c) => c.productCode === product).map((c) => ({ code: product, market: campaignMarket(c.parsedMarket, c.account?.market) }))], new Map()).isSplit(product);
    const productOrders = split ? everyMarket.filter((o) => o.market === market) : everyMarket;
    const cur = currencyGate(currency);
    const missing = mergeMissing(...rowNoRate);
    const moneyBlock = !cur.ok
      ? cur.why
      : clashing.has(product)
        ? `رمز المنتج ${product} متضارب بنظام الطلبات (متجرين بنفس الرمز) — ما بنكبّر قبل ما يتصلّح`
        : missing.length
          ? missingRateText(missing)
          : runningMissing.length && rules.scale.capRunning !== null
            ? `${missingRateText(runningMissing)} — ما بنعرف مجموع ميزانيات المنتجات الشغّالة`
            : split && !market
              ? `المنتج بأكتر من سوق وسوق هالحملة مش معروف — سمّيها أو حدّد سوق حسابها`
              : null;
    const productConfirmRate = productOrders.length ? productOrders.filter((o) => CONFIRMED.has(o.status)).length / productOrders.length : null;

    // change history on this ad set: the learning guard, the steps of the ladder, the budget a week ago
    const history = await db.changeItem.findMany({ where: { objectId: s.metaId, changeSet: { state: { in: ["executed", "rolled_back"] } } }, include: { changeSet: true }, orderBy: { createdAt: "asc" } });
    const at = (h: (typeof history)[number]) => h.changeSet.executedAt ?? h.createdAt;
    const significant = history.filter((h) => isSignificant({ op: h.op as "set_budget", objectType: "adset", objectId: h.objectId, before: h.before as { dailyBudget?: number }, after: h.after as { dailyBudget?: number } }) || h.op === "create");
    const lastSig = significant.length ? at(significant[significant.length - 1]!) : s.lastSignificantEditAt ?? s.startTime ?? s.createdAt;
    const raises = history.filter((h) => h.op === "set_budget" && h.changeSet.kind === "raise_step");
    const lastRaise = raises.length ? at(raises[raises.length - 1]!) : null;
    const weekRaises = raises.filter((h) => at(h) >= new Date(now.getTime() - 7 * DAY));
    const budgetWeekAgo = weekRaises.length ? Number((weekRaises[0]!.before as { dailyBudget?: number }).dailyBudget ?? s.dailyBudget) : Number(s.dailyBudget);
    const freeze = freezes.find((f) => [s.metaId, product, s.campaign.account.metaId].includes(f.targetId));
    const econ = await db.productEconomics.findUnique({ where: { productCode: product }, select: { stockDays: true } });

    const facts: ScaleFacts = {
      adSetId: s.metaId,
      productCode: product,
      dailyBudget: Number(s.dailyBudget),
      dailyCostPerConfirmed: daily,
      confirmedMature,
      cpa7: orders.length ? Math.round((spend7 / orders.length) * 100) / 100 : null,
      tOrder: breakeven,
      ceiling: rules.scale.maxCost!,
      confirmRate,
      productConfirmRate,
      hoursSinceSignificant: (now.getTime() - lastSig.getTime()) / HOUR,
      budgetWeekAgo,
      raisesToday: raises.filter((h) => at(h) >= todayStart).length,
      hoursSinceLastRaise: lastRaise ? (now.getTime() - lastRaise.getTime()) / HOUR : Infinity,
      frozen: freeze?.reason ?? null,
      stockDays: econ?.stockDays ?? null,
      runningCap: rules.scale.capRunning,
      runningDailyPlanned: runningPlanned,
      isTest: s.campaign.stage === "TEST",
      ...(moneyBlock ? { moneyBlock } : {}),
    };
    out.push({ adSetId: s.metaId, name: s.name, accountMetaId: s.campaign.account.metaId, facts, decision: evaluateScale(facts, p), ...(cur.ok ? {} : { unit: currency }) });
  }
  return out;
}

export async function runScale(now = new Date()) {
  const rows = await gatherScale(now);
  const stats = { adsets: rows.length, raised: 0, waiting: 0, held: 0, skipped: 0, shown: 0 };
  // the owner's mode for the ladder: عارض tells and raises nothing · بزر تأكيد waits for his press · تنفيذي = as before (a raise spends: it never runs by itself on top of what the level already decides)
  const mode = effectiveOfKey("scale", await loadRuleModes());
  for (const r of rows) {
    if (!r.decision.raise) {
      stats.held++;
      continue;
    }
    // one proposal per ad set per day: a raise waiting for the owner is not proposed again
    const recent = await db.ruleRun.findFirst({ where: { rule: "scale", action: { not: "shown" }, targetId: r.adSetId, createdAt: { gte: new Date(now.getTime() - 24 * HOUR) } } });
    if (recent) {
      stats.skipped++;
      continue;
    }
    if (mode.mode === "show") {
      stats.shown++;
      await logShown({ rule: "scale", level: "adset", targetId: r.adSetId, sentence: r.decision.sentence }, now).catch(() => undefined);
      continue;
    }
    const cs = await propose(
      {
        source: "rule",
        sourceRef: "scale",
        reasonCode: "S12",
        sentence: r.decision.sentence,
        kind: "raise_step",
        accountMetaId: r.accountMetaId,
        items: [{ op: "set_budget", objectType: "adset", objectId: r.adSetId, before: { dailyBudget: r.facts.dailyBudget }, after: { dailyBudget: r.decision.newBudget! } }],
        cooldownHours: 48,
        ...(mode.mode === "confirm" ? { forceApproval: true } : {}),
      },
      { type: "rule", id: "scale" },
    );
    await db.ruleRun.create({ data: { rule: "scale", level: "adset", targetId: r.adSetId, action: "raise", alertOnly: false, sentence: r.decision.sentence, changeSetId: cs.id } });
    if (cs.state === "executed") stats.raised++;
    else stats.waiting++;
  }
  if (stats.shown) await tellShown("scale", ruleDef("scale")!.title, stats.shown, now).catch(() => undefined);
  return stats;
}
