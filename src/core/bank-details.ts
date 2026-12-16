/**
 * «تفاصيل الأرقام» of one bank video (D347) — pure. The sums of its ads' daily numbers over its whole life, turned into the rates the owner reads: click rate, cost per click, how many watched the first 3 seconds, how many finished.
 * A rate whose base is zero or missing is «—» (null), never a zero. Money is in dollars (the caller converted it with the owner's rates); orders are the pixel's purchases ÷ the owner's factor, said as an estimate.
 */
export interface DetailSums {
  spendUsd: number | null;
  impressions: number;
  linkClicks: number;
  video3s: number;
  /** people who watched to the end (p100) */
  finished: number;
  purchases: number;
  /** the spend of every ad of the same ad sets (the base of the video's share), or null when a part is not in dollars */
  adsetSpendUsd: number | null;
}
export interface Details {
  spendUsd: number | null;
  impressions: number | null;
  linkClicks: number | null;
  /** clicks ÷ impressions, in percent */
  ctr: number | null;
  /** spend ÷ clicks, dollars */
  cpc: number | null;
  /** watched 3 seconds ÷ impressions, percent */
  hold3s: number | null;
  /** watched to the end ÷ impressions, percent */
  completion: number | null;
  /** the pixel's purchases (Meta's own count) */
  metaPurchases: number | null;
  /** the share of the ad sets' spend this video took, percent */
  shareOfAdset: number | null;
}

const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export function detailsOf(s: DetailSums): Details {
  const any = s.impressions > 0 || (s.spendUsd ?? 0) > 0 || s.purchases > 0;
  return {
    spendUsd: s.spendUsd === null ? null : Math.round(s.spendUsd * 100) / 100,
    impressions: any ? s.impressions : null,
    linkClicks: any ? s.linkClicks : null,
    ctr: pct(s.linkClicks, s.impressions),
    cpc: s.spendUsd !== null && s.linkClicks > 0 ? Math.round((s.spendUsd / s.linkClicks) * 100) / 100 : null,
    hold3s: pct(s.video3s, s.impressions),
    completion: pct(s.finished, s.impressions),
    metaPurchases: any ? s.purchases : null,
    shareOfAdset: s.spendUsd !== null && s.adsetSpendUsd !== null && s.adsetSpendUsd > 0 ? Math.round((s.spendUsd / s.adsetSpendUsd) * 1000) / 10 : null,
  };
}
