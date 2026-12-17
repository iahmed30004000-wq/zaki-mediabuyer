/**
 * B7b · «جرّب قواعد المجموعات على بياناتي»: what the group rules WOULD say about each live ad group, read from the real numbers. It reads and answers; it proposes nothing, writes nothing and talks to no one:
 * a decision here is a sentence on a screen, never a change set. The rules are the owner's (`group.rules`, off until he switches a country on); the number a country is judged by is his (`campaign.rules` → `numberBasis`).
 * Same gates as the night round: Meta's and the OMS's data must be fresh, the account in dollars, spend with a rate, a sales campaign (a message campaign has no orders to judge by).
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { getRules } from "./rules";
import { loadCountryOverrides } from "./country-rules";
import { loadRates } from "./money";
import { lastSuccess } from "@/jobs/runner";
import { addDays, ammanInstant, ammanKey, eachDay, keyMs } from "@/core/dates";
import { campaignMarket } from "@/core/markets";
import { isMessageCampaign } from "@/core/today";
import { isSalesCampaign, normalizeKinds } from "@/core/campaign-kind";
import { rulesForMarket } from "@/core/country-rules";
import { currencyGate, costParams, dataGate, omsOnlyHold, type DayFact } from "@/core/rulebook";
import { WATCH } from "@/core/rules";
import { mergeMissing, missingRateText, rowCurrency, toUsd } from "@/core/currency";
import { decideGroup, groupAt, parseGroupRules, type GroupDecision, type GroupFacts, type GroupParams } from "@/core/group-rules";
import { groupFactsOf, type PastChange } from "@/core/group-facts";
import { countedFilter } from "./counted-orders";

const HOUR = 3_600_000;
/** Only orders the OMS tied to an ad are proof about that ad (an allocation is a guess). */
const AD_METHODS = ["ad_id", "naming"];
/** a technical bound on one read (a bigger account says so instead of being half read) */
const MAX_SETS = 1500;
const MAX_ADS = 6000;

export interface GroupRow {
  adSetId: string;
  accountMetaId: string;
  /** how many ad groups of its campaign are live (1 = stopping it stops the whole campaign) */
  liveSetsInCampaign: number;
  name: string;
  country: string | null;
  productCode: string | null;
  facts: GroupFacts;
  decision: GroupDecision;
}

export interface GroupHeld {
  targetId: string;
  why: string;
}

export interface GroupPlan {
  /** why nothing was judged at all (data stale, rules off…); null when the groups were judged */
  gate: string | null;
  rows: GroupRow[];
  held: GroupHeld[];
  /** how many live groups were left out because their country's rules are off */
  off: number;
}

/** the query already leaves out what is not live; this keeps the answer right whatever the read returned */
const isLive = (s: string) => !/PAUSED|ARCHIVED|DELETED/.test(s);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export async function planGroups(now = new Date()): Promise<GroupPlan> {
  const rules = parseGroupRules(await getSetting("group.rules"));
  const today = ammanKey(now);
  const anyOn = rules.base.enabled || Object.values(rules.countries).some((c) => c.enabled) || rules.seasons.some((s) => s.enabled || Object.values(s.countries ?? {}).some((c) => c.enabled));
  if (!anyOn) return { gate: "قواعد المجموعات مطفية لكل البلدان: شغّل بلد من «لبلد معيّن» لتجرّبها", rows: [], held: [], off: 0 };

  const metaAt = await lastSuccess("meta.sync");
  const omsAt = await lastSuccess("oms.sync");
  const oldest = Math.min(metaAt?.getTime() ?? 0, omsAt?.getTime() ?? 0);
  const gate = dataGate(oldest ? (now.getTime() - oldest) / HOUR : Infinity, WATCH.staleHours);
  if (!gate.ok) return { gate: gate.why, rows: [], held: [], off: 0 };

  const campaignRules = (await getRules()).rules;
  const overrides = await loadCountryOverrides();
  const fee = Number(await getSetting("economics.fx_fee")) || 0;
  const kinds = normalizeKinds(await getSetting("campaign.kind"));
  // the widest window any layer may ask for (≤ 30 days) plus the day the group started
  const windowMax = Math.max(rules.base.windowDays, ...Object.values(rules.countries).map((c) => c.windowDays ?? 0), ...rules.seasons.flatMap((s) => [s.windowDays ?? 0, ...Object.values(s.countries ?? {}).map((c) => c.windowDays ?? 0)]));
  const fromKey = addDays(today, -(windowMax + 2));
  const yesterday = addDays(today, -1);

  // only what can be judged is read: live campaigns and ad groups (a paused or archived one is nobody's concern here)
  const NOT_LIVE = [{ status: { contains: "PAUSED" } }, { status: { contains: "ARCHIVED" } }, { status: { contains: "DELETED" } }];
  const accounts = await db.adAccount.findMany({ include: { campaigns: { where: { NOT: NOT_LIVE }, include: { adsets: { where: { NOT: NOT_LIVE }, include: { ads: { select: { metaId: true } } } } } } } });
  const out: GroupPlan = { gate: null, rows: [], held: [], off: 0 };

  // first pass: which live groups are to be judged at all (a country that is switched on, an account in dollars, a sales campaign); the rest are counted or held without reading their numbers
  interface Item {
    acc: (typeof accounts)[number];
    c: (typeof accounts)[number]["campaigns"][number];
    s: (typeof accounts)[number]["campaigns"][number]["adsets"][number];
    market: string | null;
    params: GroupParams;
  }
  const items: Item[] = [];
  for (const acc of accounts) {
    const cur = currencyGate(acc.currency);
    for (const c of acc.campaigns) {
      if (!c.adsets.length || !isLive(c.status)) continue;
      const market = campaignMarket(c.parsedMarket, acc.market);
      const params = groupAt(rules, today, market);
      // a country that is not switched on is counted and nothing more is said about it
      if (!params.enabled) {
        out.off += c.adsets.length;
        continue;
      }
      if (!cur.ok) {
        if (!out.held.some((h) => h.targetId === acc.metaId)) out.held.push({ targetId: acc.metaId, why: cur.why! });
        continue;
      }
      if (isMessageCampaign(c)) {
        out.held.push({ targetId: c.metaId, why: "حملة رسائل — طلباتها من نظام الردود وما بتنقرأ لسا" });
        continue;
      }
      if (!isSalesCampaign({ metaId: c.metaId, objective: c.objective }, kinds)) {
        out.held.push({ targetId: c.metaId, why: "حملة مش مبيعات — ما بتنحكم بالطلبات" });
        continue;
      }
      for (const s of c.adsets) if (isLive(s.status)) items.push({ acc, c, s, market, params });
    }
  }
  if (items.length > MAX_SETS) return { gate: "المجموعات اللي بدها حكم أكتر من الحد: ما بنحكم على نصها", rows: [], held: [], off: 0 };
  const adIds = items.flatMap((i) => i.s.ads.map((x) => x.metaId));
  if (adIds.length > MAX_ADS) return { gate: "إعلانات المجموعات اللي بدها حكم أكتر من الحد: ما بنحكم على نصها", rows: [], held: [], off: 0 };
  if (items.length === 0) return out;

  const insights = await db.insightDaily.findMany({ where: { level: "ad", objectId: { in: adIds }, date: { gte: new Date(keyMs(fromKey)), lte: new Date(keyMs(yesterday)) } }, select: { objectId: true, date: true, spend: true, purchases: true, currency: true, source: true } });
  const rates = await loadRates();
  const currencyOfAd = new Map(items.flatMap((i) => i.s.ads.map((x) => [x.metaId, i.acc.currency] as const)));
  const noRate = new Map<string, string[]>();
  const orders = await db.attributedOrder.findMany({ where: { adId: { in: adIds }, isFake: false, ...(await countedFilter()), method: { in: AD_METHODS }, createdAtOms: { gte: ammanInstant(fromKey, "00:00") ?? new Date(keyMs(fromKey)), lt: ammanInstant(today, "00:00") ?? new Date(keyMs(today)) } }, select: { adId: true, createdAtOms: true } });

  const byAd = new Map<string, Map<string, DayFact>>();
  const dayFact = (adId: string, date: string) => {
    const m = byAd.get(adId) ?? new Map<string, DayFact>();
    byAd.set(adId, m);
    const f = m.get(date) ?? { date, spend: 0, orders: 0, purchases: 0 };
    m.set(date, f);
    return f;
  };
  for (const i of insights) {
    const f = dayFact(i.objectId, dayOf(i.date));
    const dollars = toUsd(String(i.spend), rowCurrency(i, currencyOfAd.get(i.objectId)), rates);
    if (dollars.usd === null) noRate.set(i.objectId, mergeMissing(noRate.get(i.objectId), [dollars.missing!]));
    f.spend += dollars.usd?.toNumber() ?? 0;
    f.purchases += Number(i.purchases);
  }
  for (const o of orders) if (o.adId) dayFact(o.adId, ammanKey(o.createdAtOms)).orders++;
  const factsOf = (ids: string[]): DayFact[] =>
    eachDay(fromKey, yesterday).map((date) =>
      ids.reduce<DayFact>(
        (n, id) => {
          const f = byAd.get(id)?.get(date);
          return f ? { date, spend: n.spend + f.spend, orders: n.orders + f.orders, purchases: n.purchases + f.purchases } : n;
        },
        { date, spend: 0, orders: 0, purchases: 0 },
      ),
    );
  // the OMS names the ads of an account (R-01), and some sales signal exists at all (an OMS order named an ad, or the pixel counted a purchase): without them «spent and no order» says nothing
  const attributed = new Set<string>();
  const signal = new Set<string>();
  for (const i of items) {
    for (const x of i.s.ads) {
      for (const f of byAd.get(x.metaId)?.values() ?? []) {
        if (f.orders > 0) {
          attributed.add(i.acc.metaId);
          signal.add(i.acc.metaId);
        }
        if (f.purchases > 0) signal.add(i.acc.metaId);
      }
    }
  }

  // what was done to each group's budget or status (live changes only: a trial changed nothing on Meta), grouped once
  const history = await db.changeItem.findMany({
    where: { objectId: { in: items.map((i) => i.s.metaId) }, op: { in: ["set_budget", "pause", "resume"] }, changeSet: { state: "executed", writeMode: "live" } },
    select: { objectId: true, op: true, before: true, after: true, createdAt: true, changeSet: { select: { executedAt: true, sourceRef: true, kind: true } } },
    orderBy: { createdAt: "asc" },
  });
  const past = new Map<string, PastChange[]>();
  for (const h of history) {
    const list = past.get(h.objectId) ?? [];
    list.push({ at: h.changeSet.executedAt ?? h.createdAt, op: h.op, before: (h.before as { dailyBudget?: number } | null)?.dailyBudget, after: (h.after as { dailyBudget?: number } | null)?.dailyBudget, revert: h.changeSet.sourceRef === "adset_revert" || h.changeSet.sourceRef === "group_revert", raise: h.changeSet.kind === "raise_step" });
    past.set(h.objectId, list);
  }

  for (const { acc, c, s, market, params } of items) {
    const crules = rulesForMarket(campaignRules, overrides, market);
    if (!signal.has(acc.metaId)) {
      out.held.push({ targetId: s.metaId, why: "ما في أي رقم مبيعات (لا الـ OMS ولا البكسل) — ما بنحكم" });
      continue;
    }
    if (crules.numberBasis === "oms" && !attributed.has(acc.metaId)) {
      out.held.push({ targetId: s.metaId, why: omsOnlyHold });
      continue;
    }
    const missing = mergeMissing(...s.ads.map((x) => noRate.get(x.metaId)));
    if (missing.length) {
      out.held.push({ targetId: s.metaId, why: missingRateText(missing) });
      continue;
    }
    const start = s.startTime ?? c.startTime ?? s.createdAt;
    const facts = groupFactsOf({
      days: factsOf(s.ads.map((x) => x.metaId)),
      startDay: ammanKey(start),
      windowDays: params.windowDays,
      ignoreFirstDay: crules.ignoreFirstDay,
      p: costParams({ attributionKnown: attributed.has(acc.metaId) }, crules, fee),
      budget: s.dailyBudget ? Number(s.dailyBudget) : null,
      changes: past.get(s.metaId) ?? [],
      startedAt: start,
      now,
    });
    out.rows.push({ adSetId: s.metaId, accountMetaId: acc.metaId, liveSetsInCampaign: c.adsets.filter((x) => isLive(x.status)).length, name: s.name, country: market, productCode: c.productCode, facts, decision: decideGroup(facts, params) });
  }
  return out;
}
