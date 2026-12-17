/**
 * The video verdicts, read from the real numbers (`video.verdict` rules, src/core/video-verdict.ts). READ ONLY: it answers, it writes nothing, proposes nothing, and talks to no Meta endpoint.
 * For each ad group (a running one, and a stopped one from the last month) it lists the videos in it (an ad named `{PRODUCT}_V{nnn}`) with the facts the rules read — the video's share of the group's spend,
 * the days it ran, its real orders and the cost of one, how many times the bank has wronged it — and the verdict the owner's rules give. The colours of the screen and the night round's stops read this one function.
 * Spend is each ad's whole life (Meta's own numbers, dollars); real orders are the OMS orders tied to the ad by its id or its name (an allocation is a guess and is not counted). With no such order anywhere in the
 * account the orders and the cost are «not known», never zero.
 */
import { db } from "./db";
import { getSetting } from "./settings";
import { spendConverter } from "./money";
import { lastSuccess } from "@/jobs/runner";
import { dataGate } from "@/core/rulebook";
import { WATCH } from "@/core/rules";
import { ammanKey } from "@/core/dates";
import { adVideo } from "@/core/bank-table";
import { flowAt, parseFlow } from "@/core/bank-flow";
import { numberOf } from "@/core/bank-states";
import { campaignMarket } from "@/core/markets";
import type { RuleMode } from "@/core/rule-mode";
import { currencyGate } from "@/core/rulebook";
import { isMessageCampaign } from "@/core/today";
import { isSalesCampaign, normalizeKinds } from "@/core/campaign-kind";
import { GROUP_TONE, VERDICT_TONE, groupStateOf, judgeVideo, parseVideoDoc, settleVerdict, stopsAllowed, type GroupState, type Tone, type Verdict, type VideoVerdictDoc } from "@/core/video-verdict";
import { countedFilter } from "./counted-orders";

const HOUR = 3_600_000;
const DAY = 86_400_000;
/** only orders the OMS tied to an ad are proof about that ad */
const AD_METHODS = ["ad_id", "naming"];
/** technical bounds on one read: a bigger account says so instead of being half read */
const MAX_SETS = 600;
const MAX_ADS = 6000;
/** a stopped group stays on the screen this long after it stopped */
const STOPPED_KEEP_DAYS = 30;
const CHUNK = 1500;

export interface VideoRow {
  adId: string;
  adName: string;
  /** `PRODUCT_V183` */
  video: string;
  live: boolean;
  spendUsd: number | null;
  sharePct: number | null;
  days: number | null;
  orders: number | null;
  cpo: number | null;
  wrongedTimes: number;
  verdict: Verdict | null;
  tone: Tone | null;
  /** the mode of the rule that decided: عارض (tells only) · بزر تأكيد · تنفيذي; null = no rule decided */
  mode: RuleMode | null;
  /** the rule said stop and the group may spare it (never the last `keepMin` live videos) */
  stop: boolean;
  /** the rule said stop but the group would be left with too few live videos */
  stopHeld: boolean;
  ruleName: string | null;
  /** «ليش؟»: the numbers of this video in one line */
  why: string;
}

export interface GroupVerdictRow {
  adSetId: string;
  accountMetaId: string;
  name: string;
  country: string | null;
  productCode: string | null;
  state: GroupState;
  tone: Tone;
  spendUsd: number | null;
  liveVideos: number;
  /** every live ad of the group (video or not) and the live groups of its campaign: what a stop would take down (the pause gate's scope) */
  liveAdsInSet: number;
  liveSetsInCampaign: number;
  videos: VideoRow[];
  /** why no stop is ever carried out for this group (a message or non-sales campaign, an account not in dollars): its orders are not the OMS's to count, so «sold nothing» says nothing. null = a stop may be carried out. */
  heldWhy: string | null;
  /** how many videos the answer left out of this group (the screen says so) */
  videosCut?: number;
}

export interface VideoVerdictPlan {
  /** why nothing was read at all; null when the groups were read */
  gate: string | null;
  /** the numbers are older than the watch limit (the screen says so; the night round refuses to act on them) */
  stale: boolean;
  groups: GroupVerdictRow[];
  doc: VideoVerdictDoc;
  capped: boolean;
}

const money = (n: number | null) => (n === null ? "—" : `$${(Math.round(n * 100) / 100).toString()}`);

/** «حصته 8% من صرف المجموعة · 9 أيام · 3 طلبات بتكلفة $4.5» — the video's own numbers, in plain words */
export function whyOf(v: Pick<VideoRow, "sharePct" | "days" | "orders" | "cpo" | "spendUsd" | "wrongedTimes">): string {
  const parts = [
    v.sharePct === null ? "حصته من الصرف —" : `حصته ${Math.round(v.sharePct * 10) / 10}% من صرف المجموعة`,
    v.days === null ? "أيامه —" : `${v.days} يوم`,
    v.orders === null ? "طلباته —" : v.orders === 0 ? `صرف ${money(v.spendUsd)} وما باع` : `${v.orders} طلب بتكلفة ${money(v.cpo)}`,
  ];
  if (v.wrongedTimes > 0) parts.push(`انظلم ${v.wrongedTimes} مرة`);
  return parts.join(" · ");
}

export async function planVideoVerdicts(now = new Date()): Promise<VideoVerdictPlan> {
  const doc = parseVideoDoc(await getSetting("video.verdict"));
  const empty = (gate: string | null, capped = false): VideoVerdictPlan => ({ gate, stale: false, groups: [], doc, capped });
  const metaAt = await lastSuccess("meta.sync");
  const ageH = metaAt ? (now.getTime() - metaAt.getTime()) / HOUR : Infinity;
  const stale = !dataGate(ageH, WATCH.staleHours).ok;
  const omsAt = await lastSuccess("oms.sync");
  const omsStale = !dataGate(omsAt ? (now.getTime() - omsAt.getTime()) / HOUR : Infinity, WATCH.staleHours).ok;

  const since = new Date(now.getTime() - STOPPED_KEEP_DAYS * DAY);
  const NOT_LIVE = [{ status: { contains: "PAUSED" } }, { status: { contains: "ARCHIVED" } }, { status: { contains: "DELETED" } }];
  const sets = await db.adSet.findMany({
    where: { OR: [{ NOT: NOT_LIVE }, { updatedAt: { gte: since } }], ads: { some: { name: { contains: "_V", mode: "insensitive" } } } },
    select: { metaId: true, name: true, status: true, updatedAt: true, campaign: { select: { metaId: true, name: true, objective: true, parsedObjective: true, status: true, parsedMarket: true, productCode: true, adsets: { select: { status: true } }, account: { select: { metaId: true, market: true, currency: true } } } }, ads: { select: { metaId: true, name: true, status: true } } },
    orderBy: { updatedAt: "desc" },
    take: MAX_SETS + 1,
  });
  if (sets.length === 0) return { ...empty(null), stale };
  const capped = sets.length > MAX_SETS;
  const mine = sets.slice(0, MAX_SETS);
  const adIds = mine.flatMap((s) => s.ads.map((a) => a.metaId));
  if (adIds.length > MAX_ADS) return { ...empty("إعلانات المجموعات أكتر من الحد: ما بنحكم على نصها", true), stale };

  // spend per ad: its whole life, converted to dollars (a currency with no rate leaves the ad «not known»)
  const conv = await spendConverter();
  const spend = new Map<string, { usd: number | null; first: number | null; last: number | null }>();
  for (let i = 0; i < adIds.length; i += CHUNK) {
    const rows = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: adIds.slice(i, i + CHUNK) } }, _sum: { spend: true }, _min: { date: true }, _max: { date: true } });
    for (const r of rows) {
      const cur = spend.get(r.objectId) ?? { usd: 0, first: null, last: null };
      const usd = conv.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
      cur.usd = usd === null || cur.usd === null ? null : cur.usd + usd.toNumber();
      if (r._min.date) cur.first = cur.first === null ? r._min.date.getTime() : Math.min(cur.first, r._min.date.getTime());
      if (r._max.date) cur.last = cur.last === null ? r._max.date.getTime() : Math.max(cur.last, r._max.date.getTime());
      spend.set(r.objectId, cur);
    }
  }
  // real orders per ad (the OMS named the ad); an account the OMS names no ad of has no real-order number at all
  const orderRows = await db.attributedOrder.groupBy({ by: ["adId"], where: { adId: { in: adIds }, isFake: false, ...(await countedFilter()), method: { in: AD_METHODS } }, _count: { _all: true } });
  const ordersOf = new Map(orderRows.filter((o) => o.adId).map((o) => [o.adId!, o._count._all]));
  const accountHasOrders = new Map<string, boolean>();
  for (const s of mine) {
    const acc = s.campaign.account.metaId;
    if (s.ads.some((a) => (ordersOf.get(a.metaId) ?? 0) > 0)) accountHasOrders.set(acc, true);
  }

  // how many times the bank wronged each video (the bank's own rows)
  const products = [...new Set(mine.flatMap((s) => s.ads.map((a) => adVideo(a.name)?.product).filter((p): p is string => !!p)))];
  const bank = products.length ? await db.videoBankItem.findMany({ where: { productCode: { in: products }, videoNumber: { not: null } }, select: { productCode: true, videoNumber: true, country: true, wrongedTimes: true } }) : [];
  // the largest count found for a video: under its own country first, then under a row with no country (two rows of one video never overwrite each other)
  const wronged = new Map<string, number>();
  for (const b of bank) {
    const n = numberOf(b.videoNumber);
    if (n === null) continue;
    const key = `${b.productCode.toUpperCase()}|${n}|${(b.country ?? "").toUpperCase()}`;
    wronged.set(key, Math.max(wronged.get(key) ?? 0, b.wrongedTimes));
  }
  const flow = parseFlow(await getSetting("bank.flow"));
  const kinds = normalizeKinds(await getSetting("campaign.kind"));
  const today = ammanKey(now);
  const todayMs = Date.parse(`${today}T00:00:00Z`);

  const groups: GroupVerdictRow[] = [];
  for (const s of mine) {
    // a group is running only when its campaign is too (an active ad set under a paused campaign delivers nothing)
    const state = groupStateOf(`${s.status} ${s.campaign.status}`);
    const country = campaignMarket(s.campaign.parsedMarket, s.campaign.account.market);
    // a message campaign (its orders come from the replies system), a campaign that is not for sales, or an account not in dollars: the verdict is shown, no stop is ever carried out, and «sold nothing» is not read
    const cur = currencyGate(s.campaign.account.currency);
    const heldWhy = isMessageCampaign(s.campaign) ? "حملة رسائل: طلباتها من نظام الردود" : !isSalesCampaign({ metaId: s.campaign.metaId, objective: s.campaign.objective }, kinds) ? "حملة مش مبيعات" : !cur.ok ? cur.why : null;
    const knowsOrders = accountHasOrders.get(s.campaign.account.metaId) === true && heldWhy === null;
    // the group's whole spend, every ad of it (a video's share is a share of THIS)
    // the group's spend: the ads that have numbers (an ad with none has not spent anything we know of); one with a currency that has no rate makes the group's spend unknown
    const withNumbers = s.ads.map((a) => spend.get(a.metaId)).filter((x): x is NonNullable<typeof x> => !!x);
    const total: number | null = withNumbers.some((x) => x.usd === null) ? null : withNumbers.reduce((n, x) => n + (x.usd ?? 0), 0);
    const maxTimes = flowAt(flow, today, country ?? undefined).maxWrongedTimes;
    const videos: VideoRow[] = [];
    for (const a of s.ads) {
      const v = adVideo(a.name);
      if (!v) continue;
      const sp = spend.get(a.metaId);
      // an ad with no daily numbers has no known spend (never zero)
      const usd = sp ? sp.usd : null;
      const live = !/PAUSED|ARCHIVED|DELETED|DISAPPROVED/.test(a.status ?? "") && state === "success";
      const sharePct = usd !== null && total !== null && total > 0 ? (usd / total) * 100 : null;
      const lastMs = live || sp?.last === null || sp?.last === undefined ? todayMs : sp.last;
      const days = sp && sp.first !== null ? Math.max(1, Math.round((lastMs - sp.first) / DAY) + 1) : null;
      // a late order push would make «sold nothing» wrong: with the OMS data old, the orders are not known
      const orders = knowsOrders && !omsStale ? (ordersOf.get(a.metaId) ?? 0) : null;
      const cpo = orders !== null && orders > 0 && usd !== null ? usd / orders : null;
      const times = Math.max(wronged.get(`${v.product}|${v.number}|${(country ?? "").toUpperCase()}`) ?? 0, wronged.get(`${v.product}|${v.number}|`) ?? 0);
      let verdict: Verdict | null = null;
      let stop = false;
      let ruleName: string | null = null;
      // the product in the ad's name must be the campaign's own: another product's `X_V012` never takes this video's count (and is never stopped by it)
      const productOk = !s.campaign.productCode || s.campaign.productCode.toUpperCase() === v.product;
      const given = !productOk ? null : judgeVideo({ groupState: state, sharePct, days, cpo, orders, spend: usd, wrongedTimes: times }, doc.rules);
      if (given) {
        const settled = settleVerdict(given, times, maxTimes);
        verdict = settled.verdict;
        stop = settled.stop && live && heldWhy === null && !!s.campaign.productCode;
        ruleName = settled.verdict !== given.verdict ? `${settled.ruleName} (انظلم قبل: فاشل نهائياً وبينوقّف)` : settled.ruleName;
      }
      const row: VideoRow = { adId: a.metaId, adName: a.name, video: `${v.product}_V${String(v.number).padStart(3, "0")}`, live, spendUsd: usd, sharePct, days, orders, cpo, wrongedTimes: times, verdict, tone: verdict ? VERDICT_TONE[verdict] : null, mode: given && productOk ? given.mode : null, stop, stopHeld: false, ruleName, why: "" };
      row.why = whyOf(row);
      videos.push(row);
    }
    if (videos.length === 0) continue;
    // a running group is never left with fewer than `keepMin` live videos: the lowest share is stopped first, the rest wait
    const liveVideos = videos.filter((x) => x.live).length;
    if (state === "success") {
      const allowed = new Set(stopsAllowed(liveVideos, videos.filter((x) => x.stop && x.mode !== "show").map((x) => ({ adId: x.adId, stop: true, sharePct: x.sharePct ?? 101 })), doc.keepMin).map((x) => x.adId));
      for (const x of videos) if (x.stop && x.mode !== "show" && !allowed.has(x.adId)) Object.assign(x, { stop: false, stopHeld: true });
    }
    groups.push({ adSetId: s.metaId, accountMetaId: s.campaign.account.metaId, name: s.name, country, productCode: s.campaign.productCode, state, tone: GROUP_TONE[state], spendUsd: total, heldWhy, liveVideos, liveAdsInSet: s.ads.filter((a) => !/PAUSED|ARCHIVED|DELETED|DISAPPROVED/.test(a.status ?? "")).length, liveSetsInCampaign: s.campaign.adsets.filter((x) => !/PAUSED|ARCHIVED|DELETED/.test(x.status)).length, videos });
  }
  return { gate: null, stale, groups, doc, capped };
}
