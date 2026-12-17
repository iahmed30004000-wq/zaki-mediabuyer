/** The video verdicts' stops: only behind the owner's switch, only in running groups and on fresh numbers, one batch through the night round's own gate, with the pause gate's scope. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NightDecision } from "@/core/rulebook";
import { type VideoVerdictDoc } from "@/core/video-verdict";
import { startingVideoDoc } from "./support/starting-values";
import type { GroupVerdictRow, VideoRow, VideoVerdictPlan } from "@/server/video-verdict-plan";

const s = vi.hoisted(() => ({ plan: null as unknown, acted: [] as NightDecision[], act: { changes: 1, skipped: 0, requests: 2, alarms: 0 }, cap: null as number | null, capSeen: undefined as unknown, before: [] as { rule: string; target: string }[] }));
vi.mock("@/server/rules", () => ({ getRules: async () => ({ rules: { maxPausesPerRound: s.cap } }) }));
vi.mock("@/server/db", () => ({ db: { ruleRun: { findMany: async ({ where }: { where: { rule: { in: string[] }; targetId: { in: string[] } } }) => s.before.filter((b) => where.rule.in.includes(b.rule) && where.targetId.in.includes(b.target)).map((b) => ({ targetId: b.target })) } } }));
vi.mock("@/server/video-verdict-plan", () => ({ planVideoVerdicts: async () => s.plan }));
vi.mock("@/jobs/night-round", () => ({ actOnDecisions: async (d: NightDecision[], _n: Date, _deps: unknown, cap: unknown) => ((s.acted = d), (s.capSeen = cap), s.act) }));
import { MAX_STOPS_PER_ROUND, runVideoStops, stopsByMode } from "@/jobs/video-stops";

const NOW = new Date("2026-12-16T22:00:00Z");
const video = (o: Partial<VideoRow>): VideoRow => ({ adId: "a1", adName: "n", video: "KAMA_V001", live: true, spendUsd: 5, sharePct: 4, days: 9, orders: 1, cpo: 5, wrongedTimes: 0, verdict: "wronged", tone: "wronged", mode: "auto", stop: true, stopHeld: false, ruleName: "حصته قليلة", why: "حصته 4% من صرف المجموعة", ...o });
const group = (o: Partial<GroupVerdictRow>): GroupVerdictRow => ({ adSetId: "S1", accountMetaId: "act_1", name: "g", country: "SY", productCode: "KAMA", state: "success", tone: "ok", spendUsd: 100, liveVideos: 4, liveAdsInSet: 4, liveSetsInCampaign: 2, heldWhy: null, videos: [video({})], ...o });
const plan = (o: Partial<VideoVerdictPlan> = {}, doc: Partial<VideoVerdictDoc> = {}): VideoVerdictPlan => ({ gate: null, stale: false, capped: false, groups: [group({})], doc: { ...startingVideoDoc(), rules: startingVideoDoc().rules.map((r) => (r.stop ? { ...r, mode: "auto" as const } : r)), ...doc }, ...o });

beforeEach(() => Object.assign(s, { plan: plan(), acted: [], act: { changes: 1, skipped: 0, requests: 2, alarms: 0 }, cap: null, capSeen: undefined, before: [] }));

describe("runVideoStops", () => {
  it("every rule in «عارض» (the default): nothing is asked and no heavy read is needed; one rule in «تنفيذي بزر تأكيد» or «تنفيذي» wakes it", async () => {
    const show = startingVideoDoc().rules.map((r) => ({ ...r, mode: "show" as const }));
    s.plan = plan({}, { rules: show });
    expect(await runVideoStops(NOW)).toMatchObject({ asked: 0, note: expect.stringContaining("عارض") });
    expect(s.acted).toEqual([]);
    expect(stopsByMode({ ...startingVideoDoc(), rules: show })).toBe(false);
    expect(stopsByMode({ ...startingVideoDoc(), rules: show.map((r) => (r.stop ? { ...r, mode: "confirm" as const } : r)) })).toBe(true);
    // an off rule or a rule that does not stop an ad never wakes it
    expect(stopsByMode({ ...startingVideoDoc(), rules: show.map((r) => ({ ...r, mode: "auto" as const, enabled: false })) })).toBe(false);
  });
  it("the rule's own mode travels with each decision to the gate", async () => {
    s.plan = plan({ groups: [group({ videos: [video({ adId: "a1", mode: "confirm" }), video({ adId: "a2", video: "KAMA_V002", mode: "show" })] })] });
    await runVideoStops(NOW);
    expect(s.acted.map((d) => [d.targetId, d.mode])).toEqual([["a1", "confirm"], ["a2", "show"]]);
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
  it("the batch can never stop the group's last live ad by itself: each stop reads the live ads left, so the last one is a request (never a pause by the site)", async () => {
    s.plan = plan({ groups: [group({ liveAdsInSet: 3, liveSetsInCampaign: 2, videos: [video({ adId: "k1", video: "KAMA_V001" }), video({ adId: "k2", video: "KAMA_V002" }), video({ adId: "k3", video: "KAMA_V003" })] })] }, { keepMin: 0 });
    await runVideoStops(NOW);
    expect(s.acted.map((d) => [d.targetId, d.scope])).toEqual([["k1", "ad"], ["k2", "ad"], ["k3", "last_ad"]]);
    s.plan = plan({ groups: [group({ liveAdsInSet: 2, liveSetsInCampaign: 1, videos: [video({ adId: "m1" }), video({ adId: "m2", video: "KAMA_V002" })] })] });
    await runVideoStops(NOW);
    expect(s.acted.map((d) => d.scope)).toEqual(["ad", "campaign"]);
  });
  it("a group held (a message or non-sales campaign, an account not in dollars) is never asked", async () => {
    s.plan = plan({ groups: [group({ heldWhy: "حملة رسائل: طلباتها من نظام الردود" })] });
    expect((await runVideoStops(NOW)).note).toBe("ما في إعلان لازم ينوقّف");
    expect(s.acted).toEqual([]);
  });
  it("what the night round (or an earlier night, or the group rules) already asked about in 48 hours is not asked again, so an unanswered request does not come back every night", async () => {
    s.plan = plan({ groups: [group({ videos: [video({ adId: "n1" }), video({ adId: "n2", video: "KAMA_V002" }), video({ adId: "n3", video: "KAMA_V003" })] })] });
    s.before = [{ rule: "video_verdict", target: "n1" }, { rule: "ad_spend_no_sale", target: "n2" }];
    const r = await runVideoStops(NOW);
    expect(s.acted.map((d) => d.targetId)).toEqual(["n3"]);
    expect(r.skipped).toBe(2);
    s.before = [{ rule: "group_stop", target: "S1" }];
    await runVideoStops(NOW);
    expect(s.acted.map((d) => d.targetId)).toEqual(["n3"]); // the previous batch stays: this round asked nothing
    expect((await runVideoStops(NOW)).note).toBe("ما في إعلان لازم ينوقّف");
  });
  it("the round's own cap on pauses the site makes by itself is handed to the gate", async () => {
    s.cap = 3;
    await runVideoStops(NOW);
    expect(s.capSeen).toBe(3);
  });
  it("cases of a rule in «عارض» come last: they never use up the round's room for the rules that act", async () => {
    const shows = Array.from({ length: MAX_STOPS_PER_ROUND }, (_, i) => video({ adId: `s${i}`, video: `KAMA_V1${String(i).padStart(2, "0")}`, mode: "show" }));
    s.plan = plan({ groups: [group({ liveAdsInSet: 200, videos: [...shows, video({ adId: "real", video: "KAMA_V999", mode: "confirm" })] })] });
    await runVideoStops(NOW);
    expect(s.acted.map((d) => d.targetId)).toContain("real");
  });
});
