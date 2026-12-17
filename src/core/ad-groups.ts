/**
 * THE AD-GROUP CARDS of the ads page (D356, the owner's design 17/12) — pure. The base of the page is a card per AD SET («مجموعة»): a campaign is only a filter, never a level of the page. This turns the table's rows into cards, filters them with the owner's
 * dropdowns, and adds up the small cards on top. Every number is the row's own (the calculator's); a number a row does not have is «—» (null), never a made-up zero. The limits that say «ناجحة» or «فاشلة» are the owner's rules (`campaign.rules`: the target and the break-even),
 * and every number of a card that is a limit is read from the settings — none is fixed here.
 */
import type { TableRow } from "@/lib/ads-table";
import type { RowStatus } from "./ads-model";
import { budgetStepAllowed } from "./budget-bounds";
import { familyLineOf } from "./product-family";

export type GroupVerdict = "success" | "fail" | null;
export const GROUP_VERDICT_AR: Record<"success" | "fail", string> = { success: "ناجحة", fail: "فاشلة" };

export interface GroupVideo {
  id: string;
  name: string;
  status: RowStatus;
  /** the product word and number of its name (`AAA_V10`), or null when the name carries none */
  video: { product: string; number: number } | null;
  /** the range's own numbers for the ad */
  spend: number | null;
  orders: number | null;
  costPerOrder: number | null;
}

export interface GroupCard {
  id: string;
  /** the account (Meta id), the market (SY · JO …) and the campaign it belongs to — filters, never levels */
  account: string | null;
  market: string;
  campaignId: string;
  campaignName: string;
  /** the name the owner reads: product · page · AS number · start day */
  name: { product: string | null; page: string | null; asNumber: string | null; startDay: string | null };
  rawName: string;
  productCode: string | null;
  status: RowStatus;
  running: boolean;
  /** the four numbers that are always shown */
  spend: number | null;
  budget: number | null;
  orders: number | null;
  costPerOrder: number | null;
  /** the detail numbers (one tap away) */
  clicks: number | null;
  impressions: number | null;
  confirmed: number | null;
  delivered: number | null;
  profit: number | null;
  verdict: GroupVerdict;
  canScale: boolean;
  videos: GroupVideo[];
}

const AS = /(?:^|[^A-Za-z])AS[ _-]?(\d{1,3})(?![0-9])/i;
const V = /(?:^|[^A-Za-z0-9])([A-Za-z][A-Za-z0-9]{0,11})_V0*(\d{1,6})(?![0-9])/i;

/** «AS03» → "03" from an ad set's name; null when the name carries none */
export const asNumberOf = (name: string): string | null => AS.exec(name)?.[1] ?? null;
const videoOf = (name: string): { product: string; number: number } | null => {
  const m = V.exec(name);
  return m ? { product: m[1]!.toUpperCase(), number: Number(m[2]) } : null;
};

/** the owner's rules say if a group is a success or a failure: under or at his target cost = success, over his break-even = fail, between = no verdict (null). With no target typed there is no success; with no break-even there is no failure — never a guess. */
export function groupVerdictOf(cost: number | null, target: number | null, breakeven: number | null): GroupVerdict {
  if (cost === null) return null;
  if (target !== null && cost <= target) return "success";
  if (breakeven !== null && cost > breakeven) return "fail";
  return null;
}

/** the ad sets of the table's campaigns as cards (a campaign with no ad set gives none) */
export function groupsOf(rows: readonly TableRow[], rules: { target: number | null }): GroupCard[] {
  const out: GroupCard[] = [];
  for (const c of rows) {
    for (const s of c.children) {
      // a group with no product the table knows: the product a family word says, from its campaign's name, its own name or its videos' names (YuvaHoodie…); none = it stays «بلا منتج»
      const family = s.product || c.product ? null : (familyLineOf(c.name) ?? familyLineOf(s.name) ?? s.children.map((a) => familyLineOf(a.name)).find((f) => f) ?? null);
      const videos: GroupVideo[] = s.children.map((a) => ({ id: a.id, name: a.name, status: a.status, video: videoOf(a.name), spend: a.m.spend, orders: a.m.orders, costPerOrder: a.m.costPerOrder }));
      out.push({
        id: s.id,
        account: s.account ?? c.account ?? null,
        market: s.market || c.market,
        campaignId: c.id,
        campaignName: c.name,
        name: { product: s.product?.name ?? c.product?.name ?? family?.label ?? null, page: s.pages[0] ?? null, asNumber: asNumberOf(s.name), startDay: s.startTime ? s.startTime.slice(0, 10) : null },
        rawName: s.name,
        productCode: s.product?.code ?? c.product?.code ?? family?.code ?? null,
        status: s.status,
        running: s.status === "active" || s.status === "learning",
        spend: s.m.spend,
        budget: s.budget ?? null,
        orders: s.m.orders,
        costPerOrder: s.m.costPerOrder,
        clicks: s.counts?.clicks ?? null,
        impressions: s.counts?.impressions ?? null,
        confirmed: s.counts?.confirmed ?? null,
        delivered: s.counts?.delivered ?? null,
        profit: s.m.profit,
        verdict: groupVerdictOf(s.m.costPerOrder, rules.target, s.breakeven),
        canScale: !!s.canScale,
        videos,
      });
    }
  }
  return out;
}

// ───────────────────────────── the dropdown filters ─────────────────────────────

export type RunFilter = "running" | "stopped" | "hidden" | "archive" | "all";
export interface GroupFilters {
  account: string | "all";
  country: string | "all";
  product: string | "all";
  /** running · stopped · hidden (the ones the person hid) · all (everything but the hidden) */
  state: RunFilter;
  verdict: "success" | "fail" | "none" | "all";
  campaign: string | "all";
}
/** how many of the six filters are on (one place: the folded bar and the bar itself say the same number) */
export const activeGroupFilters = (f: GroupFilters): number => [f.account, f.country, f.product, f.state, f.verdict, f.campaign].filter((v) => v !== "all").length;
export const NO_GROUP_FILTERS: GroupFilters = { account: "all", country: "all", product: "all", state: "all", verdict: "all", campaign: "all" };

/** D370: the sort of the bar (the same dropdown the bank has): the biggest spend first is what the page always did */
export const GROUP_SORTS = ["spend", "newest", "orders", "cost"] as const;
export type GroupSort = (typeof GROUP_SORTS)[number];
export const GROUP_SORT_AR: Record<GroupSort, string> = { spend: "الأكثر صرف", newest: "الأجدد", orders: "الأكثر طلبات", cost: "الأرخص تكلفة" };
export const groupSortOf = (v: string | undefined): GroupSort => ((GROUP_SORTS as readonly string[]).includes(v ?? "") ? (v as GroupSort) : "spend");

export function groupFiltersOf(q: { acct?: string; cn?: string; product?: string; st?: string; vd?: string; camp?: string }): GroupFilters {
  return {
    account: q.acct && /^act_\d{5,25}$/.test(q.acct) ? q.acct : "all",
    country: q.cn && /^[A-Za-z]{2}$/.test(q.cn) ? q.cn.toUpperCase() : "all",
    product: q.product && /^[A-Za-z0-9_]{1,40}$/.test(q.product) ? q.product : "all",
    state: q.st === "running" || q.st === "stopped" || q.st === "hidden" || q.st === "archive" ? q.st : "all",
    verdict: q.vd === "success" || q.vd === "fail" || q.vd === "none" ? q.vd : "all",
    campaign: q.camp && /^[A-Za-z0-9_-]{3,40}$/.test(q.camp) ? q.camp : "all",
  };
}

/** the cards that pass every dropdown; the hidden ones (by this person) are out unless the filter says «مخفي» */
export function filterGroups(groups: readonly GroupCard[], f: GroupFilters, hidden: ReadonlySet<string>): GroupCard[] {
  return groups.filter(
    (g) =>
      (f.state === "hidden" ? hidden.has(g.id) : !hidden.has(g.id)) &&
      (f.account === "all" || g.account === f.account) &&
      (f.country === "all" || g.market === f.country) &&
      (f.product === "all" || g.productCode === f.product) &&
      (f.state === "all" || f.state === "hidden" || f.state === "archive" || (f.state === "running") === g.running) &&
      (f.verdict === "all" || (f.verdict === "none" ? g.verdict === null : g.verdict === f.verdict)) &&
      (f.campaign === "all" || g.campaignId === f.campaign),
  );
}

/** pinned cards first (in the order the person pinned them), then running before stopped, then the biggest spend; a missing spend is last */
export function orderGroups(groups: readonly GroupCard[], pinned: readonly string[], sort: GroupSort = "spend"): GroupCard[] {
  const rank = (g: GroupCard) => (pinned.includes(g.id) ? pinned.indexOf(g.id) : pinned.length + (g.running ? 0 : 1));
  // a missing number is last, never a zero; the cost is the cheapest first
  const by: Record<GroupSort, (a: GroupCard, b: GroupCard) => number> = {
    spend: (a, b) => (b.spend ?? -1) - (a.spend ?? -1),
    newest: (a, b) => (b.name.startDay ?? "").localeCompare(a.name.startDay ?? ""),
    orders: (a, b) => (b.orders ?? -1) - (a.orders ?? -1),
    cost: (a, b) => (a.costPerOrder ?? Infinity) - (b.costPerOrder ?? Infinity),
  };
  return [...groups].sort((a, b) => rank(a) - rank(b) || by[sort](a, b) || (b.spend ?? -1) - (a.spend ?? -1) || a.rawName.localeCompare(b.rawName));
}

/** what each button of the bar would show if pressed, under every OTHER filter (a count of 0 fades its button) */
export function groupBarCounts(groups: readonly GroupCard[], f: GroupFilters, hidden: ReadonlySet<string>): { verdict: Record<"success" | "fail" | "none", number>; state: Record<"running" | "stopped" | "hidden", number> } {
  const verdict = { success: 0, fail: 0, none: 0 };
  for (const g of filterGroups(groups, { ...f, verdict: "all" }, hidden)) verdict[g.verdict === "success" ? "success" : g.verdict === "fail" ? "fail" : "none"]++;
  const state = { running: 0, stopped: 0, hidden: 0 };
  for (const g of filterGroups(groups, { ...f, state: "all" }, hidden)) state[g.running ? "running" : "stopped"]++;
  state.hidden = filterGroups(groups, { ...f, state: "hidden" }, hidden).length;
  return { verdict, state };
}

// ───────────────────────────── the small cards on top ─────────────────────────────

export const CARD_KEYS = ["spend", "orders", "costPerOrder", "profit", "perProduct", "budget", "clicks"] as const;
export type CardKey = (typeof CARD_KEYS)[number];
export const CARD_AR: Record<CardKey, string> = { spend: "الصرف", orders: "الطلبات المؤكدة", costPerOrder: "تكلفة الطلب", profit: "الربح / الخسارة", perProduct: "التكلفة لكل منتج", budget: "الميزانية اليومية", clicks: "النقرات" };
/** what is on the panel before the owner changes it: the five of his design */
export const DEFAULT_CARDS: readonly CardKey[] = ["spend", "orders", "costPerOrder", "profit", "perProduct"];

/** the saved list of cards read safely: known keys only, once each, in the person's order; nothing usable = the five of the design */
export function sanitizeCards(raw: unknown): CardKey[] {
  const list = Array.isArray(raw) ? [...new Set(raw.filter((k): k is CardKey => typeof k === "string" && (CARD_KEYS as readonly string[]).includes(k)))] : [];
  return list.length ? list : [...DEFAULT_CARDS];
}

export interface Totals {
  spend: number | null;
  /** the confirmed orders (the OMS's) of the cards on screen; null when none of them knows */
  orders: number | null;
  /** spend ÷ orders over the cards that know BOTH (never a spend with no orders divided by a zero) */
  costPerOrder: number | null;
  profit: number | null;
  budget: number | null;
  clicks: number | null;
  perProduct: { code: string; name: string; spend: number | null; orders: number | null; cost: number | null }[];
}

const add = (a: number | null, b: number | null): number | null => (b === null ? a : (a ?? 0) + b);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** the totals of the cards on screen: a sum skips a card that does not know the number (and stays null when none knows) */
export function totalsOf(groups: readonly GroupCard[], names: ReadonlyMap<string, string>): Totals {
  let spend: number | null = null, orders: number | null = null, profit: number | null = null, budget: number | null = null, clicks: number | null = null;
  let costSpend = 0;
  let costOrders = 0;
  const per = new Map<string, { spend: number | null; orders: number | null; cs: number; co: number }>();
  const familyNames = new Map<string, string>();
  for (const g of groups) {
    spend = add(spend, g.spend);
    orders = add(orders, g.orders);
    profit = add(profit, g.profit);
    budget = add(budget, g.running ? g.budget : null);
    clicks = add(clicks, g.clicks);
    if (g.spend !== null && g.orders !== null && g.orders > 0) {
      costSpend += g.spend;
      costOrders += g.orders;
    }
    // a group with no product code: its product from its campaign's name (a family word), else «بلا منتج» — never a row named «—»
    const family = g.productCode ? null : familyLineOf(g.campaignName);
    const code = g.productCode ?? family?.code ?? "";
    if (family) familyNames.set(family.code, family.label);
    // a group that got its family from its ad set or its videos (not its campaign) carries the label in its name
    else if (g.productCode && g.name.product && !names.has(g.productCode)) familyNames.set(g.productCode, g.name.product);
    const p = per.get(code) ?? { spend: null, orders: null, cs: 0, co: 0 };
    p.spend = add(p.spend, g.spend);
    p.orders = add(p.orders, g.orders);
    if (g.spend !== null && g.orders !== null && g.orders > 0) {
      p.cs += g.spend;
      p.co += g.orders;
    }
    per.set(code, p);
  }
  return {
    spend: spend === null ? null : r2(spend),
    orders,
    costPerOrder: costOrders > 0 ? r2(costSpend / costOrders) : null,
    profit: profit === null ? null : r2(profit),
    budget: budget === null ? null : r2(budget),
    clicks,
    perProduct: [...per].map(([code, p]) => ({ code, name: code === "" ? "بلا منتج" : (names.get(code) ?? familyNames.get(code) ?? code), spend: p.spend === null ? null : r2(p.spend), orders: p.orders, cost: p.co > 0 ? r2(p.cs / p.co) : null })).sort((a, b) => (b.spend ?? -1) - (a.spend ?? -1)),
  };
}

// ───────────────────────────── what the page hands to the screen ─────────────────────────────

import type { Result, VideoResult } from "./ad-results";

export interface VideoView {
  id: string;
  /** «V10» when the name carries a number, else the name */
  label: string;
  running: boolean;
  spend: number | null;
  since: { cost: number | null; result: Result | null };
  recent: { cost: number | null; result: Result | null };
  trend: VideoResult["trend"];
  unfair: boolean | null;
  /** the site holds a stop of this ad it can undo */
  canResume: boolean;
}
export interface GroupView extends Omit<GroupCard, "videos"> {
  videos: VideoView[];
  accountName: string | null;
  /** the name of the account when its permission is «قراءة»: every button that writes is off and says why */
  readOnly: string | null;
  /** the budget the ad set had before its last executed raise (what «رجّع» goes back to), or null */
  lastRaiseBefore: number | null;
  /** the address of the ad set in Meta's ads manager, or null */
  metaUrl: string | null;
  /** the site holds a stop of THIS ad set it can undo (so «شغّل» works); a group stopped in Meta must be started in Meta */
  canResume: boolean;
  /** the account bills in dollars (a typed budget is in dollars) */
  dollars: boolean;
  pinned: boolean;
}

/** the ad set's address in Meta's ads manager (only from numeric ids) */
export function metaUrlOf(account: string | null, adSetId: string): string | null {
  const act = (account ?? "").replace(/^act_/, "");
  return /^\d{5,20}$/.test(act) && /^\d{5,25}$/.test(adSetId) ? `https://adsmanager.facebook.com/adsmanager/manage/adsets?act=${act}&selected_adset_ids=${adSetId}` : null;
}

/** the new daily budget of a step: «+25%» or «+5$» (a raise), rounded to cents; null when the step is not a number, the budget is not known, or the server would refuse it (under a dollar, over 100,000$, more than double) */
export function stepBudget(current: number | null, mode: "pct" | "usd", value: number): number | null {
  if (current === null || !Number.isFinite(value) || value <= 0) return null;
  const next = Math.round((mode === "pct" ? current * (1 + value / 100) : current + value) * 100) / 100;
  // the same bounds the server holds (one place): a number the server would refuse is no preview
  return budgetStepAllowed(current, next) ? next : null;
}
