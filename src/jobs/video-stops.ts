/**
 * THE VIDEO VERDICTS' STOPS, carried out by the night round — only when the owner switched `run` on (`video.verdict`, off by default). Once a day (the night round acts once per Amman day), every ad whose verdict says «وقّف إعلانو»
 * in a RUNNING group is asked together, in one batch, through the same gate as every other pause (`actOnDecisions`: the account's own choice «تلقائي / يدوي», the owner's request when the ad is the group's last or stopping it would stop
 * the whole group or campaign, the round's pause cap, the 24-hour cooldown, the run log). The plan already keeps `keepMin` live videos in each group (the lowest share goes first) and never marks an ad of a stopped group.
 * Nothing is written to Meta here, and the numbers come from `planVideoVerdicts` (data older than the watch limit is refused: a stop is never carried out on old numbers).
 */
import { adScope } from "@/core/pause-gate";
import type { NightDecision } from "@/core/rulebook";
import { actOnDecisions } from "./night-round";
import { planVideoVerdicts } from "@/server/video-verdict-plan";

/** the most stops one round asks (a technical bound: the change service does many reads and writes per proposal) */
export const MAX_STOPS_PER_ROUND = 40;

export interface VideoStopsResult {
  /** why nothing was looked at (the switch is off, the numbers are old, the plan says no); null when it ran */
  note: string | null;
  asked: number;
  changes: number;
  requests: number;
  alarms: number;
  skipped: number;
  /** stops that waited for the next round (past the bound) */
  left: number;
}

const none = (note: string): VideoStopsResult => ({ note, asked: 0, changes: 0, requests: 0, alarms: 0, skipped: 0, left: 0 });

export async function runVideoStops(now: Date): Promise<VideoStopsResult> {
  const plan = await planVideoVerdicts(now);
  if (!plan.doc.run) return none("التوقيف مطفي");
  if (plan.gate) return none(plan.gate);
  if (plan.stale) return none("أرقام ميتا قديمة: ما بنوقّف عليها");
  const all: NightDecision[] = [];
  for (const g of plan.groups) {
    if (g.state !== "success") continue;
    for (const v of g.videos) {
      if (!v.stop || !v.live || v.verdict === null) continue;
      all.push({
        rule: "video_verdict",
        level: "ad",
        targetId: v.adId,
        accountMetaId: g.accountMetaId,
        action: "pause",
        reasonCode: "S01",
        scope: adScope(g.liveAdsInSet, g.liveSetsInCampaign),
        name: v.video,
        sentence: `اقتراح توقيف إعلان الفيديو ${v.video} (${v.verdict === "failed" ? "فاشل" : "مظلوم"}): ${v.why}. القاعدة: ${v.ruleName ?? "—"}.`,
      });
    }
  }
  if (all.length === 0) return none("ما في إعلان لازم ينوقّف");
  const decisions = all.slice(0, MAX_STOPS_PER_ROUND);
  const r = await actOnDecisions(decisions, now);
  return { note: null, asked: decisions.length, changes: r.changes, requests: r.requests, alarms: r.alarms, skipped: r.skipped, left: all.length - decisions.length };
}
