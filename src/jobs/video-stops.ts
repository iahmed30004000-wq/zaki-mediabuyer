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
import type { VideoVerdictDoc } from "@/core/video-verdict";
import { db } from "@/server/db";
import { getRules } from "@/server/rules";

const HOUR = 3_600_000;
/** what the night round asks about an ad (its own rules) and about a group (its own and the group rules') */
const AD_RULES = ["ad_spend_no_sale", "ad_spend_one_sale", "ad_days_above", "high_return"];
const GROUP_RULES = ["group_stop", "adset_above_breakeven", "adset_revert_pause"];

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

/** does any enabled rule that stops an ad carry a mode other than «عارض»? */
export const stopsByMode = (doc: VideoVerdictDoc): boolean => doc.rules.some((r) => r.enabled && r.stop && r.mode !== "show");

export async function runVideoStops(now: Date): Promise<VideoStopsResult> {
  const plan = await planVideoVerdicts(now);
  // nothing runs for rules in «عارض» (the default of a rule he writes): they are shown on screen only, so the night round does not even start it (the check is in `runVideoStopsInRound`)
  if (!stopsByMode(plan.doc)) return none("كل القواعد عارض: ما في توقيف");
  if (plan.gate) return none(plan.gate);
  if (plan.stale) return none("أرقام ميتا قديمة: ما بنوقّف عليها");
  // an ad (or its group) that the night round, the group rules or an earlier night already asked about in the last 48 hours is not asked again under this rule's name: a request the owner has not answered must not come back every night
  const since = new Date(now.getTime() - 48 * HOUR);
  const running = plan.groups.filter((g) => g.state === "success");
  const adIds = running.flatMap((g) => g.videos.filter((v) => v.stop && v.live && v.verdict !== null).map((v) => v.adId));
  const setIds = running.filter((g) => g.videos.some((v) => v.stop)).map((g) => g.adSetId);
  const [priorAds, priorSets] = adIds.length
    ? await Promise.all([
        db.ruleRun.findMany({ where: { rule: { in: [...AD_RULES, "video_verdict"] }, action: { not: "shown" }, targetId: { in: adIds }, createdAt: { gte: since } }, select: { targetId: true } }),
        db.ruleRun.findMany({ where: { rule: { in: GROUP_RULES }, action: { not: "shown" }, targetId: { in: setIds }, createdAt: { gte: since } }, select: { targetId: true } }),
      ])
    : [[], []];
  const askedAds = new Set(priorAds.map((x) => x.targetId));
  const askedSets = new Set(priorSets.map((x) => x.targetId));
  const all: NightDecision[] = [];
  let skipped = 0;
  for (const g of running) {
    if (g.heldWhy !== null) continue; // a message or non-sales campaign, an account not in dollars: never stopped by this
    if (askedSets.has(g.adSetId)) {
      skipped += g.videos.filter((v) => v.stop).length;
      continue;
    }
    // the scope is read ad by ad as the batch grows: when it asks to stop the group's last live ad, that one is a request to the owner, never a pause by the site
    let left = g.liveAdsInSet;
    for (const v of g.videos) {
      if (!v.stop || !v.live || v.verdict === null) continue;
      if (askedAds.has(v.adId)) {
        skipped++;
        continue;
      }
      all.push({
        rule: "video_verdict",
        level: "ad",
        targetId: v.adId,
        accountMetaId: g.accountMetaId,
        action: "pause",
        reasonCode: "S01",
        scope: adScope(left--, g.liveSetsInCampaign),
        name: v.video,
        ...(v.mode ? { mode: v.mode } : {}),
        sentence: `اقتراح توقيف إعلان الفيديو ${v.video} (${v.verdict === "failed" ? "فاشل" : "مظلوم"}): ${v.why}. القاعدة: ${v.ruleName ?? "—"}.`,
      });
    }
  }
  if (all.length === 0) return { ...none("ما في إعلان لازم ينوقّف"), skipped };
  // the rules that really act come first: cases of a rule in «عارض» never use up the round's room
  all.sort((a, b) => Number(a.mode === "show") - Number(b.mode === "show"));
  const decisions = all.slice(0, MAX_STOPS_PER_ROUND);
  // the round's own cap on pauses the site makes by itself applies here too
  const r = await actOnDecisions(decisions, now, undefined, (await getRules()).rules.maxPausesPerRound);
  return { note: null, asked: decisions.length, changes: r.changes, requests: r.requests, alarms: r.alarms, skipped: r.skipped + skipped, left: all.length - decisions.length };
}
