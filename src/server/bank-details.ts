/** «تفاصيل الأرقام» of one bank video, read when the owner presses it (D347): the sums of its ads' daily numbers and the link of its ad in the ads manager. Reads only; nothing is written. */
import { db } from "./db";
import { spendConverter } from "./money";
import { adCountry, adVideo } from "@/core/bank-table";
import { numberOf } from "@/core/bank-states";
import { detailsOf, type Details } from "@/core/bank-details";

export interface VideoDetails extends Details {
  /** how many ads of it ran */
  ads: number;
  firstRunDay: string | null;
  /** the link of its latest ad in the ads manager, or null */
  adsManagerUrl: string | null;
}

const MAX_ADS = 400;

export async function loadVideoDetails(id: string): Promise<VideoDetails | null> {
  const item = await db.videoBankItem.findUnique({ where: { id }, select: { productCode: true, videoNumber: true, country: true } });
  if (!item) return null;
  const n = numberOf(item.videoNumber);
  const empty: VideoDetails = { ...detailsOf({ spendUsd: null, impressions: 0, linkClicks: 0, video3s: 0, finished: 0, purchases: 0, adsetSpendUsd: null }), ads: 0, firstRunDay: null, adsManagerUrl: null };
  if (n === null) return empty;
  const product = item.productCode.toUpperCase();
  const candidates = await db.ad.findMany({
    where: { name: { contains: `${product}_V`, mode: "insensitive" } },
    select: { metaId: true, name: true, startTime: true, createdAt: true, adSetId: true, adSet: { select: { campaign: { select: { name: true, account: { select: { metaId: true } } } } } } },
    orderBy: { createdAt: "desc" },
    take: MAX_ADS,
  });
  const mine = candidates.filter((a) => {
    const v = adVideo(a.name);
    return v && v.product === product && v.number === n && (!item.country || adCountry(a.name, a.adSet.campaign.name) === item.country.toUpperCase());
  });
  if (mine.length === 0) return empty;
  const money = await spendConverter();
  const sumOf = async (ids: string[]) => {
    const rows = await db.insightDaily.groupBy({ by: ["objectId", "currency", "source"], where: { level: "ad", objectId: { in: ids } }, _sum: { spend: true, impressions: true, linkClicks: true, video3s: true, p100: true, purchases: true } });
    let spend: number | null = 0;
    const t = { impressions: 0, linkClicks: 0, video3s: 0, finished: 0, purchases: 0 };
    for (const r of rows) {
      const usd = money.usd({ objectId: r.objectId, spend: r._sum.spend, currency: r.currency, source: r.source }).usd;
      spend = usd === null || spend === null ? null : spend + usd.toNumber();
      t.impressions += r._sum.impressions ?? 0;
      t.linkClicks += r._sum.linkClicks ?? 0;
      t.video3s += r._sum.video3s ?? 0;
      t.finished += r._sum.p100 ?? 0;
      t.purchases += r._sum.purchases ?? 0;
    }
    return { spend, ...t };
  };
  const own = await sumOf(mine.map((a) => a.metaId));
  // the base of the share: every ad of the same ad sets (the video's ads included)
  const setIds = [...new Set(mine.map((a) => a.adSetId))];
  const siblings = await db.ad.findMany({ where: { adSetId: { in: setIds } }, select: { metaId: true }, take: 2000 });
  const base = await sumOf(siblings.map((a) => a.metaId));
  const latest = mine[0]!;
  const act = latest.adSet.campaign.account.metaId.replace(/^act_/, "");
  const first = mine.map((a) => (a.startTime ?? a.createdAt).toISOString().slice(0, 10)).sort()[0] ?? null;
  return {
    ...detailsOf({ spendUsd: own.spend, impressions: own.impressions, linkClicks: own.linkClicks, video3s: own.video3s, finished: own.finished, purchases: own.purchases, adsetSpendUsd: base.spend }),
    ads: mine.length,
    firstRunDay: first,
    adsManagerUrl: /^\d{5,20}$/.test(act) && /^\d{5,25}$/.test(latest.metaId) ? `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${act}&selected_ad_ids=${latest.metaId}` : null,
  };
}
