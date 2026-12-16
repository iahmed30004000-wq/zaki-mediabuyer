/** The video verdicts' stops: only behind the owner's switch, only in running groups and on fresh numbers, one batch through the night round's own gate, with the pause gate's scope. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NightDecision } from "@/core/rulebook";
import { DEFAULT_VIDEO_DOC, type VideoVerdictDoc } from "@/core/video-verdict";
import type { GroupVerdictRow, VideoRow, VideoVerdictPlan } from "@/server/video-verdict-plan";

const s = vi.hoisted(() => ({ plan: null as unknown, acted: [] as NightDecision[], act: { changes: 1, skipped: 0, requests: 2, alarms: 0 } }));
vi.mock("@/server/video-verdict-plan", () => ({ planVideoVerdicts: async () => s.plan }));
vi.mock("@/jobs/night-round", () => ({ actOnDecisions: async (d: NightDecision[]) => ((s.acted = d), s.act) }));
import { MAX_STOPS_PER_ROUND, runVideoStops } from "@/jobs/video-stops";

const NOW = new Date("2026-12-16T22:00:00Z");
const video = (o: Partial<VideoRow>): VideoRow => ({ adId: "a1", adName: "n", video: "KAMA_V001", live: true, spendUsd: 5, sharePct: 4, days: 9, orders: 1, cpo: 5, wrongedTimes: 0, verdict: "wronged", tone: "wronged", stop: true, stopHeld: false, ruleName: "حصته قليلة", why: "حصته 4% من صرف المجموعة", ...o });
const group = (o: Partial<GroupVerdictRow>): GroupVerdictRow => ({ adSetId: "S1", accountMetaId: "act_1", name: "g", country: "SY", productCode: "KAMA", state: "success", tone: "ok", spendUsd: 100, liveVideos: 4, liveAdsInSet: 4, liveSetsInCampaign: 2, videos: [video({})], ...o });
const plan = (o: Partial<VideoVerdictPlan> = {}, doc: Partial<VideoVerdictDoc> = {}): VideoVerdictPlan => ({ gate: null, stale: false, capped: false, groups: [group({})], doc: { ...DEFAULT_VIDEO_DOC, run: true, ...doc }, ...o });

beforeEach(() => Object.assign(s, { plan: plan(), acted: [], act: { changes: 1, skipped: 0, requests: 2, alarms: 0 } }));

describe("runVideoStops", () => {
  it("with the switch off nothing is asked, whatever the verdicts say", async () => {
    s.plan = plan({}, { run: false });
    expect(await runVideoStops(NOW)).toMatchObject({ note: "التوقيف مطفي", asked: 0 });
    expect(s.acted).toEqual([]);
  });
  it("old numbers or a plan gate stop nothing", async () => {
    s.plan = plan({ stale: true });
    expect(await runVideoStops(NOW)).toMatchObject({ asked: 0, note: expect.stringContaining("قديمة") });
    s.plan = plan({ gate: "المجموعات أكتر من الحد" });
    expect((await runVideoStops(NOW)).note).toBe("المجموعات أكتر من الحد");
    expect(s.acted).toEqual([]);
  });
  it("a stop is a pause of the AD, by the pause gate's scope, through the night round's own door, in one batch", async () => {
    s.plan = plan({ groups: [group({}), group({ adSetId: "S2", liveAdsInSet: 1, liveSetsInCampaign: 1, videos: [video({ adId: "a2", video: "KAMA_V002", verdict: "failed", tone: "bad" })] })] });
    const r = await runVideoStops(NOW);
    expect(r).toMatchObject({ note: null, asked: 2, changes: 1, requests: 2 });
    expect(s.acted.map((d) => [d.rule, d.level, d.action, d.targetId, d.scope, d.accountMetaId])).toEqual([
      ["video_verdict", "ad", "pause", "a1", "ad", "act_1"],
      ["video_verdict", "ad", "pause", "a2", "campaign", "act_1"],
    ]);
    expect(s.acted[0]!.sentence).toContain("KAMA_V001");
    expect(s.acted[0]!.sentence).toContain("مظلوم");
    expect(s.acted[1]!.sentence).toContain("فاشل");
  });
  it("only running groups, live ads that the verdict says to stop; a held stop or an ad with no verdict is never asked", async () => {
    s.plan = plan({
      groups: [
        group({ state: "failed", tone: "bad", videos: [video({ adId: "x1" })] }),
        group({ adSetId: "S3", videos: [video({ adId: "x2", stop: false, stopHeld: true }), video({ adId: "x3", live: false }), video({ adId: "x4", verdict: null, tone: null }), video({ adId: "x5" })] }),
      ],
    });
    await runVideoStops(NOW);
    expect(s.acted.map((d) => d.targetId)).toEqual(["x5"]);
  });
  it("nothing to stop is a word; more than the bound waits for the next round", async () => {
    s.plan = plan({ groups: [group({ videos: [video({ stop: false })] })] });
    expect((await runVideoStops(NOW)).note).toBe("ما في إعلان لازم ينوقّف");
    s.plan = plan({ groups: [group({ videos: Array.from({ length: MAX_STOPS_PER_ROUND + 5 }, (_, i) => video({ adId: `v${i}` })) })] });
    const r = await runVideoStops(NOW);
    expect(r).toMatchObject({ asked: MAX_STOPS_PER_ROUND, left: 5 });
  });
});
