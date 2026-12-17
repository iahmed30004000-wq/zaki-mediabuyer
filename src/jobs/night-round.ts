/**
 * night.round (v6 · P10) — the ONE place where the site's rules turn into changes. Once a day, from the owner's night-round time (Amman) for a
 * few hours, it reads `campaign.rules` (what the owner edits and Claude reads), judges the last full days, and turns each decision into a change
 * set through the change service (src/server/changes.ts: simulate · level · approve · execute · verify). Then the scale ladder runs, on the same rules.
 *
 *   • it refuses to decide on stale data, and on an account whose currency is not USD (it says so, once);
 *   • spend that has no exchange rate is never read as dollars: what stands on it is held (v6 · P11), and the return stop is judged market by market;
 *   • «no orders» is a verdict only when the OMS names the ads (R-01); otherwise the pixel's purchases × his factor are the signal, and with no signal at all nothing is judged;
 *   • days are Amman days (R-14), the age of an object comes from its start time (R-13), the cost of the window is the window's, never the lifetime's (R-09);
 *   • every number he has not typed keeps its rule silent — a missing number is never a zero (R-10);
 *   • nothing here talks to Meta: a decision is a proposal, the dry-run default and the live gate live in the change service.
 */
import { db } from "@/server/db";
import { getSetting } from "@/server/settings";
import { audit } from "@/server/audit";
import { effectiveMode, routeUnderMode, ruleDef, type RuleModes } from "@/core/rule-mode";
import { loadRuleModes, logShown, tellShown } from "@/server/rule-modes";
import { parseVideoDoc } from "@/core/video-verdict";
import { getRules } from "@/server/rules";
import { propose } from "@/server/changes";
import { explainSafety } from "@/agents/monitor";
import { addDays, ammanClock, ammanInstant, ammanKey, eachDay, keyMs } from "@/core/dates";
import { breakevenOf, type CampaignRules } from "@/core/rules-v2";
import { currencyGate, dataGate, judgeAd, judgeAdSet, judgeProductReturn, nightDue, type DayFact, type Held, type NightDecision } from "@/core/rulebook";
import { WATCH } from "@/core/rules";
import { mergeMissing, missingRateText, rowCurrency, toUsd } from "@/core/currency";
import { isMessageCampaign } from "@/core/today";
import { isSalesCampaign, normalizeKinds } from "@/core/campaign-kind";
import { rulesForMarket } from "@/core/country-rules";
import { loadCountryOverrides } from "@/server/country-rules";
import { campaignMarket, marketLabel, productMarkets, splitKey, type ProductConflict } from "@/core/markets";
import { loadRates } from "@/server/money";
import type { ChangeItemDraft } from "@/core/changeset";
import { runScale } from "./scale-run";
import { routeOf, pauseModeOf, type PauseMode } from "@/core/pause-gate";
import { loadPauseModes, noticeRound, openPauseRequest, raiseManualAlarm, raiseManualAlert } from "@/server/pause-request";
import { lastSuccess } from "./runner";
import { countedFilter } from "@/server/counted-orders";

const HOUR = 3_600_000;
const SHIPPED = new Set(["shipped", "delivered", "returned"]);
/** The days gathered back from yesterday: the longest of the owner's windows, with room. */
const WINDOW_DAYS = 10;
/** Only orders the OMS tied to an ad are proof about that ad (an allocation is a guess). */
const AD_METHODS = ["ad_id", "naming"];

export interface NightPlan {
  decisions: NightDecision[];
  held: Held[];
  /** why the whole round did not decide (stale data); null when it did */
  gate: string | null;
}

const isLive = (s: string) => !/PAUSED|ARCHIVED|DELETED/.test(s);
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Everything the rulebook needs, read once, and its verdicts. Pure of side effects: nothing is proposed here. */
export async function planNight(now = new Date(), rulesIn?: CampaignRules): Promise<NightPlan> {
  const rules = rulesIn ?? (await getRules()).rules;
  // step 14: each market is judged by its own rules (the base with the owner's overrides); none saved = the base for every market, as before
  const overrides = await loadCountryOverrides();
  const fee = Number(await getSetting("economics.fx_fee")) || 0;
  const decisions: NightDecision[] = [];
  const held: Held[] = [];

  // data first: Meta AND the OMS must have really pulled (a skipped pull is not a pull — R-06)
  const metaAt = await lastSuccess("meta.sync");
  const omsAt = await lastSuccess("oms.sync");
  const oldest = Math.min(metaAt?.getTime() ?? 0, omsAt?.getTime() ?? 0);
  const gate = dataGate(oldest ? (now.getTime() - oldest) / HOUR : Infinity, WATCH.staleHours);
  if (!gate.ok) return { decisions, held, gate: gate.why };

  const todayKey = ammanKey(now);
  const yesterday = addDays(todayKey, -1);
  const fromKey = addDays(todayKey, -WINDOW_DAYS);
  const fromAt = ammanInstant(fromKey, "00:00") ?? new Date(now.getTime() - WINDOW_DAYS * 24 * HOUR);
  const toAt = ammanInstant(todayKey, "00:00") ?? now;

  const kinds = normalizeKinds(await getSetting("campaign.kind"));
  const accounts = await db.adAccount.findMany({ include: { campaigns: { include: { adsets: { include: { ads: true } } } } } });
  const adIds = accounts.flatMap((a) => a.campaigns.flatMap((c) => c.adsets.flatMap((s) => s.ads.map((x) => x.metaId))));
  const insights = await db.insightDaily.findMany({ where: { level: "ad", objectId: { in: adIds }, date: { gte: new Date(keyMs(fromKey)), lte: new Date(keyMs(yesterday)) } }, select: { objectId: true, date: true, spend: true, purchases: true, currency: true, source: true } });
  const rates = await loadRates();
  const currencyOfAd = new Map(accounts.flatMap((a) => a.campaigns.flatMap((c) => c.adsets.flatMap((s) => s.ads.map((x) => [x.metaId, a.currency] as const)))));
  /** ad → currencies of its spend with no rate */
  const noRate = new Map<string, string[]>();
  const orders = await db.attributedOrder.findMany({ where: { adId: { in: adIds }, isFake: false, ...(await countedFilter()), method: { in: AD_METHODS }, createdAtOms: { gte: fromAt, lt: toAt } }, select: { adId: true, createdAtOms: true } });

  const days = new Map<string, Map<string, DayFact>>();
  const dayFact = (adId: string, date: string) => {
    const m = days.get(adId) ?? new Map<string, DayFact>();
    days.set(adId, m);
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
    eachDay(fromKey, yesterday).map((date) => ids.reduce<DayFact>((n, id) => {
      const f = days.get(id)?.get(date);
      return f ? { date, spend: n.spend + f.spend, orders: n.orders + f.orders, purchases: n.purchases + f.purchases } : n;
    }, { date, spend: 0, orders: 0, purchases: 0 }));

  // what the ladder did to each ad set (live only: a trial changed nothing on Meta)
  const setIds = accounts.flatMap((a) => a.campaigns.flatMap((c) => c.adsets.map((s) => s.metaId)));
  const history = await db.changeItem.findMany({ where: { objectId: { in: setIds }, op: "set_budget", changeSet: { state: "executed", writeMode: "live" } }, include: { changeSet: true }, orderBy: { createdAt: "asc" } });
  const at = (h: (typeof history)[number]) => h.changeSet.executedAt ?? h.createdAt;

  for (const acc of accounts) {
    const cur = currencyGate(acc.currency);
    if (!cur.ok) {
      held.push({ targetId: acc.metaId, level: "account", why: cur.why! });
      continue;
    }
    const accAds = acc.campaigns.flatMap((c) => c.adsets.flatMap((s) => s.ads.map((x) => x.metaId)));
    const attributionKnown = accAds.some((id) => (days.get(id) ? [...days.get(id)!.values()].some((f) => f.orders > 0) : false));
    const signalKnown = attributionKnown || accAds.some((id) => (days.get(id) ? [...days.get(id)!.values()].some((f) => f.purchases > 0) : false));

    for (const c of acc.campaigns) {
      if (!isLive(c.status)) continue;
      // D228: a message campaign's orders come from the replies system, which the numbers do not read yet — «no sale» on it would be a guess, so nothing is proposed for it (the dashboard says the same, once)
      if (isMessageCampaign(c)) {
        held.push({ targetId: c.metaId, level: "campaign", why: "حملة رسائل — طلباتها من نظام الردود وما بتنقرأ لسا، فما بنحكم عليها بالمبيعات" });
        continue;
      }
      // D231: a campaign that is not for sales (hiring, followers…: the owner's mark, else Meta's objective) has no orders to judge by
      if (!isSalesCampaign({ metaId: c.metaId, objective: c.objective }, kinds)) {
        held.push({ targetId: c.metaId, level: "campaign", why: "حملة مش مبيعات — ما بتنحكم بالطلبات" });
        continue;
      }
      const product = c.productCode;
      const crules = rulesForMarket(rules, overrides, campaignMarket(c.parsedMarket, acc.market));
      const breakeven = breakevenOf(crules, product);
      const liveSets = c.adsets.filter((x) => isLive(x.status)).length;
      for (const s of c.adsets) {
        if (!isLive(s.status)) continue;
        const start = s.startTime ?? c.startTime ?? s.createdAt;
        // spend that cannot be read in dollars: the ad set and its ads are held, with the currency named
        const missing = mergeMissing(...s.ads.map((x) => noRate.get(x.metaId)));
        if (missing.length) {
          held.push({ targetId: s.metaId, level: "adset", why: missingRateText(missing) });
          continue;
        }
        const setDays = factsOf(s.ads.map((x) => x.metaId));
        const mine = history.filter((h) => h.objectId === s.metaId);
        const raise = [...mine].reverse().find((h) => h.changeSet.kind === "raise_step");
        const revert = raise ? [...mine].reverse().find((h) => (h.changeSet.sourceRef === "adset_revert" || h.changeSet.sourceRef === "group_revert") && at(h) > at(raise)) : undefined;
        const verdict = judgeAdSet({
          adSetId: s.metaId, name: s.name, accountMetaId: acc.metaId, productCode: product, dailyBudget: s.dailyBudget ? Number(s.dailyBudget) : null,
          ageHours: (now.getTime() - start.getTime()) / HOUR, startDay: ammanKey(start), days: setDays, attributionKnown, signalKnown, breakeven,
          lastRaise: raise ? { at: at(raise), from: Number((raise.before as { dailyBudget?: number }).dailyBudget ?? 0), to: Number((raise.after as { dailyBudget?: number }).dailyBudget ?? 0) } : null,
          lastRevertAt: revert ? at(revert) : null, activeSetsInCampaign: liveSets,
        }, crules, now, fee);
        if (verdict.held) held.push(verdict.held);
        if (verdict.decision) {
          decisions.push(verdict.decision);
          continue; // the whole ad set stops tonight: its ads are not judged one by one
        }
        // the ads of this ad set, the worst spenders first; the last active one is never stopped
        let active = s.ads.filter((x) => isLive(x.status)).length;
        const judged = s.ads.filter((x) => isLive(x.status)).map((x) => ({ x, facts: factsOf([x.metaId]) })).sort((a, b) => b.facts.reduce((n, f) => n + f.spend, 0) - a.facts.reduce((n, f) => n + f.spend, 0));
        const setSpend = factsOf(s.ads.map((x) => x.metaId)).reduce((n, f) => n + f.spend, 0) * (attributionKnown ? 1 + fee : 1);
        for (const { x, facts } of judged) {
          const adStart = x.startTime ?? s.startTime ?? x.createdAt;
          const v = judgeAd({ adId: x.metaId, name: x.name, accountMetaId: acc.metaId, adSetId: s.metaId, adSetAgeHours: (now.getTime() - start.getTime()) / HOUR, activeInAdSet: active, adSetSpend: setSpend, startDay: ammanKey(adStart), days: facts, attributionKnown, signalKnown, breakeven, activeSetsInCampaign: liveSets }, crules, fee);
          if (v.held) held.push(v.held);
          if (v.decision) {
            decisions.push(v.decision);
            active--;
          }
        }
      }
    }
  }

  // the product's return stop (the owner's share of the first N shipments), market by market for a product seen in two (v6 · P11)
  const counts = await db.attributedOrder.groupBy({ by: ["productCode", "market", "status"], where: { isFake: false }, _count: { _all: true } });
  const markets = productMarkets([...counts.map((c) => ({ code: c.productCode, market: c.market })), ...accounts.flatMap((a) => a.campaigns.map((c) => ({ code: c.productCode, market: campaignMarket(c.parsedMarket, a.market) })))], new Map());
  const byProduct = new Map<string, { code: string; market: string | null; shipments: number; returned: number }>();
  for (const c of counts) {
    const split = markets.isSplit(c.productCode);
    const key = split ? `${c.productCode}@${c.market}` : c.productCode;
    const x = byProduct.get(key) ?? { code: c.productCode, market: split ? c.market : null, shipments: 0, returned: 0 };
    if (SHIPPED.has(c.status)) x.shipments += c._count._all;
    if (c.status === "returned") x.returned += c._count._all;
    byProduct.set(key, x);
  }
  const stored = await getSetting("oms.product_conflicts");
  const clashing = new Set((Array.isArray(stored) ? (stored as ProductConflict[]) : []).filter((c) => c.kind === "catalogue").map((c) => c.code));
  for (const [key, x] of byProduct) {
    // a campaign whose market nobody knows is stopped with this market's (a stop only lowers spend), and the sentence says so
    const unplaced = x.market && accounts.some((a) => a.campaigns.some((c) => c.productCode === x.code && isLive(c.status) && !campaignMarket(c.parsedMarket, a.market)));
    const label = x.market ? `${x.code} (${marketLabel(x.market)}${unplaced ? " ومعه حملاته اللي سوقها مش معروف" : ""})` : x.code;
    const d = judgeProductReturn({ productCode: key, label, shipments: x.shipments, returned: x.returned, shipmentsToDate: x.shipments }, rules);
    if (!d) continue;
    if (clashing.has(x.code)) held.push({ targetId: x.code, level: "product", why: `رمز المنتج ${x.code} متضارب بنظام الطلبات (متجرين بنفس الرمز) — المرتجع ممكن يكون لمنتجين` });
    else decisions.push(d);
  }
  return { decisions, held, gate: null };
}

/** The items a night decision becomes. */
export async function itemsFor(d: NightDecision): Promise<ChangeItemDraft[]> {
  if (d.level === "ad") {
    const ad = await db.ad.findUnique({ where: { metaId: d.targetId } });
    return ad ? [{ op: "pause", objectType: "ad", objectId: d.targetId, before: { status: ad.status }, after: { status: "PAUSED" } }] : [];
  }
  if (d.level === "adset") {
    const s = await db.adSet.findUnique({ where: { metaId: d.targetId } });
    if (!s) return [];
    const b = s.dailyBudget ? Number(s.dailyBudget) : undefined;
    if (d.action === "reduce") return b && d.newBudget !== undefined && d.newBudget < b ? [{ op: "set_budget", objectType: "adset", objectId: d.targetId, before: { dailyBudget: b }, after: { dailyBudget: d.newBudget } }] : [];
    return [{ op: "pause", objectType: "adset", objectId: d.targetId, before: { status: s.status, dailyBudget: b }, after: { status: "PAUSED" } }];
  }
  // a line of one market (`CODE@JO`) stops that market's campaigns and the ones with no market — never one known to be another market's
  const { code, suffix } = splitKey(d.targetId);
  const all = await db.campaign.findMany({ where: { status: { not: "PAUSED" }, productCode: code }, include: { account: true } });
  const campaigns = suffix ? all.filter((c) => (campaignMarket(c.parsedMarket, c.account?.market) ?? suffix) === suffix) : all;
  return campaigns.filter((c) => isLive(c.status)).map((c) => ({ op: "pause" as const, objectType: "campaign" as const, objectId: c.metaId, before: { status: c.status, dailyBudget: c.dailyBudget ? Number(c.dailyBudget) : undefined }, after: { status: "PAUSED" } }));
}

const COOLDOWN_HOURS = 24;

export interface ActDeps {
  modes: () => Promise<Record<string, PauseMode>>;
  accounts: () => Promise<{ metaId: string; name: string; dailyCap: unknown }[]>;
  recent: (d: NightDecision, since: Date) => Promise<boolean>;
  propose: typeof propose;
  items: (d: NightDecision) => Promise<ChangeItemDraft[]>;
  logRun: (d: NightDecision, action: string, changeSetId: string | null) => Promise<void>;
  alarm: (d: NightDecision) => Promise<void>;
  alarmAlert: (accountMetaId: string | null, name: string, count: number) => Promise<void>;
  request: (d: NightDecision, cap: number | null, now: Date) => Promise<{ created: boolean }>;
  notice: (accountMetaId: string | null, name: string, count: number, now: Date) => Promise<void>;
  explain: (id: string, lines: string[]) => Promise<unknown>;
  /** the owner's mode for each built-in rule (absent = every rule as today) */
  ruleModes?: () => Promise<RuleModes>;
  /** «عارض»: one notice per rule for the round */
  shown?: (rule: string, count: number, now: Date) => Promise<void>;
}

const REAL: ActDeps = {
  modes: loadPauseModes,
  accounts: () => db.adAccount.findMany({ select: { metaId: true, name: true, dailyCap: true } }),
  recent: async (d, since) => !!(await db.ruleRun.findFirst({ where: { rule: d.rule, targetId: d.targetId, action: { notIn: ["request", "alarm", "shown"] }, createdAt: { gte: since } } })),
  propose,
  items: itemsFor,
  logRun: async (d, action, changeSetId) => {
    if (action === "shown") return logShown({ rule: d.rule, level: d.level, targetId: d.targetId, sentence: d.sentence }, new Date());
    await db.ruleRun.create({ data: { rule: d.rule, level: d.level, targetId: d.targetId, action, alertOnly: !changeSetId, sentence: d.sentence, changeSetId } });
  },
  alarm: raiseManualAlarm,
  alarmAlert: raiseManualAlert,
  request: openPauseRequest,
  notice: noticeRound,
  explain: (id, lines) => explainSafety(id, lines).catch(() => null),
  ruleModes: loadRuleModes,
  shown: (rule, count, now) => tellShown(rule, ruleDef(rule)?.title ?? rule, count, now),
};

/**
 * What the night round does with each verdict (step 13; the choice and the scopes are src/core/pause-gate.ts):
 *   - a budget cut goes as it always has;
 *   - on a «يدوي» account every stop is an alarm and nothing is sent;
 *   - on a «تلقائي» account (every account today) one ad of several is paused by the site; the last active ad, a whole ad set, a whole campaign or a product is a REQUEST for the owner, never a pause;
 *   - a round's requests for one account are told in one notice.
 */
/** the most requests «تنفيذي بزر تأكيد» rules open for single ads in one round */
export const MAX_CONFIRM_REQUESTS = 40;

export async function actOnDecisions(decisions: NightDecision[], now: Date, deps: ActDeps = REAL, maxPauses: number | null = null) {
  const out = { changes: 0, skipped: 0, requests: 0, alarms: 0, shown: 0 };
  const modes = await deps.modes();
  const ruleModes = (await deps.ruleModes?.()) ?? {};
  const shownBy = new Map<string, number>();
  const byAccount = new Map((await deps.accounts()).map((a) => [a.metaId, a]));
  const asked = new Map<string | null, number>();
  const raised = new Map<string | null, number>();
  let selfPauses = 0;
  let confirmAsks = 0;
  for (let d of decisions) {
    try {
      if (await deps.recent(d, new Date(now.getTime() - COOLDOWN_HOURS * HOUR))) {
        out.skipped++;
        continue;
      }
      let route = routeOf(pauseModeOf(modes, d.accountMetaId), { action: d.action, scope: d.scope });
      // step 15 · the owner's cap on what a round pauses BY ITSELF (empty = no cap, today): past it a pause is a request for him, never dropped
      if (route === "propose" && d.action === "pause") {
        if (maxPauses !== null && selfPauses >= maxPauses) {
          d = { ...d, scope: "round_cap" };
          route = "request";
        }
      }
      // the rule's own mode (the owner's choice for a built-in rule, or the mode a written rule carries) can only NARROW what the gate allows: عارض tells and does nothing, تنفيذي بزر تأكيد waits for his press
      const ruleMode = effectiveMode(d.mode ?? ruleModes[d.rule], false).mode;
      let waits = false;
      if (ruleMode === "show") {
        await deps.logRun(d, "shown", null);
        shownBy.set(d.rule, (shownBy.get(d.rule) ?? 0) + 1);
        out.shown++;
        continue;
      }
      if (ruleMode) {
        const under = routeUnderMode(route, ruleMode, d.action);
        route = under.route;
        waits = under.waits;
      }
      if (route === "alarm") {
        await deps.alarm(d);
        raised.set(d.accountMetaId, (raised.get(d.accountMetaId) ?? 0) + 1);
        out.alarms++;
        continue;
      }
      if (route === "request" && ruleMode === "confirm" && d.scope === "ad" && ++confirmAsks > MAX_CONFIRM_REQUESTS) {
        // the owner's inbox is not filled by one round: the rest wait for the next night
        out.skipped++;
        continue;
      }
      if (route === "request") {
        const acc = d.accountMetaId ? byAccount.get(d.accountMetaId) : undefined;
        const r = await deps.request(d, acc?.dailyCap ? Number(acc.dailyCap) : null, now);
        if (r.created) {
          await deps.logRun(d, "request", null);
          out.requests++;
          asked.set(d.accountMetaId, (asked.get(d.accountMetaId) ?? 0) + 1);
        }
        continue;
      }
      const items = await deps.items(d);
      if (!items.length) continue;
      const cs = await deps.propose({ source: "rule", sourceRef: d.rule === "adset_revert" ? "adset_revert" : d.rule, reasonCode: d.reasonCode, sentence: d.sentence, kind: d.action === "pause" ? "safety_pause" : "safety_reduce", accountMetaId: d.accountMetaId, items, cooldownHours: COOLDOWN_HOURS, ...(waits ? { forceApproval: true } : {}) }, { type: "rule", id: d.rule });
      out.changes++;
      if (d.action === "pause") selfPauses++;
      await deps.logRun(d, d.action, cs.id).catch((e) => console.error("run log failed:", e instanceof Error ? e.message : e));
      // M01 reads the first few safety actions of the run (internal model; nothing changes on its word)
      if (cs.state === "executed" && out.changes <= 3) await deps.explain(cs.id, [d.sentence, ...items.map((i) => `${i.op} ${i.objectType} ${i.objectId}`)]);
    } catch (e) {
      // one verdict that cannot be carried (a refused text, a failed write) never stops the others
      console.error("night round decision failed:", d.rule, d.targetId, e instanceof Error ? e.message : e);
      out.skipped++;
    }
  }
  for (const [rule, n] of shownBy) await deps.shown?.(rule, n, now).catch((e) => console.error("shown notice failed:", e instanceof Error ? e.message : e));
  // one red notice per manual account for the round, however many ads
  for (const [acct, c] of raised) await deps.alarmAlert(acct, acct ? (byAccount.get(acct)?.name ?? acct) : "منتج", c).catch((e) => console.error("manual alert failed:", e instanceof Error ? e.message : e));
  // a round's requests for one account reach his phone as ONE notice that counts them
  for (const [acct, n] of asked) await deps.notice(acct, acct ? (byAccount.get(acct)?.name ?? acct) : "منتج", n, now);
  return out;
}

/** The group rules inside the night round: only when the owner switched `group.round` on. A failure is a word in the round's stats, never an error that stops the round. Imported late: group-run takes `actOnDecisions` from this file. */
export async function runGroupsInRound(now: Date): Promise<Record<string, unknown> | null> {
  try {
    if ((await getSetting("group.round")) !== true) return null;
    const { runGroups } = await import("./group-run");
    const r = await runGroups(now);
    // the press leaves an audit row; the clock leaves one too, so it is visible that the round (not a person) made these proposals
    await audit({ type: "system", id: "night.round" }, "groups.propose", undefined, { after: { judged: r.judged, raised: r.raised, waiting: r.waiting, reverted: r.reverted, stopRequests: r.stopRequests, skipped: r.skipped, left: r.left, replaced: r.replaced, replacedTrial: r.replacedTrial } }).catch((e) => console.error("audit failed:", e instanceof Error ? e.message : e));
    return { ...r };
  } catch (e) {
    const why = e instanceof Error ? e.message.slice(0, 200) : "خطأ";
    console.error("group rules in the night round failed:", why);
    // the owner is told once a day that his switch did nothing tonight
    await db.alert.create({ data: { kind: "groups.round_failed", tone: "warn", text: "قواعد المجموعات ما اشتغلت بجولة الليل: جرّب «اقترح التغييرات» بإيدك", href: "/rules" } }).catch(() => undefined);
    return { failed: true, why };
  }
}

/** The video verdicts' stops inside the night round: only when a rule he wrote that stops an ad is in «تنفيذي بزر تأكيد» or «تنفيذي» (a rule in «عارض» is shown on screen and costs the round nothing). A failure is a word in the round's stats and one alert, never an error that stops the round. Imported late (it takes `actOnDecisions` from this file). */
export async function runVideoStopsInRound(now: Date): Promise<Record<string, unknown> | null> {
  try {
    const doc = parseVideoDoc(await getSetting("video.verdict"));
    const { runVideoStops, stopsByMode } = await import("./video-stops");
    if (!stopsByMode(doc)) return null;
    const r = await runVideoStops(now);
    await audit({ type: "system", id: "night.round" }, "videos.stop", undefined, { after: { asked: r.asked, changes: r.changes, requests: r.requests, alarms: r.alarms, skipped: r.skipped, left: r.left, note: r.note } }).catch((e) => console.error("audit failed:", e instanceof Error ? e.message : e));
    return { ...r };
  } catch (e) {
    const why = e instanceof Error ? e.message.slice(0, 200) : "خطأ";
    console.error("video stops in the night round failed:", why);
    await db.alert.create({ data: { kind: "videos.round_failed", tone: "warn", text: "توقيف الفيديوهات ما اشتغل بجولة الليل: شوف «الحكم بالألوان» بإيدك", href: "/ads/videos?view=verdict" } }).catch(() => undefined);
    return { failed: true, why };
  }
}

/** The night round: the gate and the window, the plan, the proposals, then the ladder (and the group rules when the owner switched them on). One acting run per Amman day. */
export async function runNight(now = new Date()) {
  const { rules } = await getRules();
  if (!nightDue(ammanClock(now), rules.nightRound)) return { acted: false, skipped: "outside the night-round window" };
  const day = ammanKey(now);
  const done = await db.jobRun.findFirst({ where: { job: "night.round", slot: { startsWith: day }, status: "ok", stats: { path: ["acted"], equals: true } } });
  if (done) return { acted: false, skipped: "already ran tonight" };

  const plan = await planNight(now, rules);
  if (plan.gate) {
    // not an acting run: the next hour of the window tries again; the owner is told once per day that the round is waiting
    const told = await db.alert.findFirst({ where: { kind: "night.waiting", createdAt: { gte: new Date(keyMs(day)) } } });
    if (!told) await db.alert.create({ data: { kind: "night.waiting", tone: "warn", text: `جولة الليل مستنية: ${plan.gate}`, href: "/inbox" } });
    return { acted: false, waiting: plan.gate };
  }

  const stats = { acted: true, decisions: plan.decisions.length, changes: 0, skipped: 0, held: plan.held.length, requests: 0, alarms: 0, scale: null as unknown };
  Object.assign(stats, await actOnDecisions(plan.decisions, now, REAL, rules.maxPausesPerRound));
  stats.scale = await runScale(now);
  // B7e: the owner's switch «شغّلها كمان بجولة الليل» (off by default): the group rules make the same proposals as his press, through the same doors. Never fails the round.
  const groups = await runGroupsInRound(now);
  if (groups) Object.assign(stats, { groups });
  // the owner's video verdicts: the stops, in one batch, only behind his own switch (`video.verdict` → run)
  const videos = await runVideoStopsInRound(now);
  if (videos) Object.assign(stats, { videos });
  return stats;
}
