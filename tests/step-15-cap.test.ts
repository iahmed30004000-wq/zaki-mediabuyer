/**
 * Step 15 (the slice that does not wait for step 14) · the owner's cap on what a night round pauses by itself.
 * Empty = no cap = today. Past the cap a pause is a request for him — never dropped, never paused by the site.
 */
import { describe, expect, it } from "vitest";
import type { NightDecision } from "@/core/rulebook";
import { DEFAULT_RULES, readRules } from "@/core/rules-v2";
import { actOnDecisions, type ActDeps } from "@/jobs/night-round";

const NOW = new Date("2026-12-15T21:30:00Z");
const dec = (id: string, over: Partial<NightDecision> = {}): NightDecision => ({ rule: "ad_spend_no_sale", level: "ad", targetId: id, accountMetaId: "act_1", action: "pause", reasonCode: "S01", sentence: "اقتراح توقيف الإعلان X.", scope: "ad", name: id, ...over });

function deps({ modes, ...over }: Partial<Omit<ActDeps, "modes">> & { modes?: Record<string, "manual"> } = {}) {
  const calls = { proposed: [] as string[], alarms: [] as string[], requests: [] as string[], alerts: [] as [string | null, number][], runs: [] as string[], notices: [] as [string | null, number][] };
  const d: ActDeps = {
    modes: async () => modes ?? {},
    accounts: async () => [{ metaId: "act_1", name: "حساب الأردن", dailyCap: 100 }, { metaId: "act_2", name: "حساب سوريا", dailyCap: null }],
    recent: async () => false,
    propose: (async (p: { items: unknown[]; sentence: string }) => {
      calls.proposed.push(p.sentence);
      return { id: "cs1", state: "executed" };
    }) as unknown as ActDeps["propose"],
    items: async () => [{ op: "pause", objectType: "ad", objectId: "AD1", before: { status: "ACTIVE" }, after: { status: "PAUSED" } }],
    logRun: async (x, action) => void calls.runs.push(`${x.targetId}:${action}`),
    alarm: async (x) => void calls.alarms.push(x.targetId),
    alarmAlert: async (a, _n, c) => void calls.alerts.push([a, c]),
    request: async (x) => {
      calls.requests.push(x.targetId);
      return { created: true };
    },
    notice: async (a, _n, c) => void calls.notices.push([a, c]),
    explain: async () => null,
    ...over,
  } as ActDeps;
  return { d, calls };
}


describe("the cap on a round's own pauses", () => {
  const four = [dec("A1"), dec("A2"), dec("A3"), dec("A4")];
  it("empty: today's round, every plain ad is paused by the site", async () => {
    const { d, calls } = deps();
    await actOnDecisions(four, NOW, d, null);
    expect(calls.proposed).toHaveLength(4);
    expect(calls.requests).toEqual([]);
  });
  it("a number: that many pauses by itself, the rest become requests (nothing is dropped)", async () => {
    const { d, calls } = deps();
    const r = await actOnDecisions(four, NOW, d, 2);
    expect(calls.proposed).toHaveLength(2);
    expect(calls.requests).toEqual(["A3", "A4"]);
    expect(r).toMatchObject({ changes: 2, requests: 2 });
  });
  it("zero: the site pauses nothing by itself", async () => {
    const { d, calls } = deps();
    await actOnDecisions(four, NOW, d, 0);
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toHaveLength(4);
  });
  it("a budget cut is not a pause: the cap never holds it", async () => {
    const { d, calls } = deps();
    await actOnDecisions([dec("S1", { rule: "adset_revert", level: "adset", action: "reduce", scope: undefined }), dec("A1")], NOW, d, 0);
    expect(calls.proposed).toHaveLength(1);
  });
  it("a pause that failed or had nothing to pause does not use up a slot", async () => {
    const { d, calls } = deps({ items: async (x) => (x.targetId === "A1" ? [] : [{ op: "pause", objectType: "ad", objectId: x.targetId, before: { status: "ACTIVE" }, after: { status: "PAUSED" } }]) });
    await actOnDecisions([dec("A1"), dec("A2"), dec("A3")], NOW, d, 1);
    expect(calls.proposed).toHaveLength(1);
    expect(calls.requests).toEqual(["A3"]);
  });
  it("a «يدوي» account's alarms never count toward the cap", async () => {
    const { d, calls } = deps({ modes: { act_1: "manual" } });
    await actOnDecisions([dec("A1"), dec("B1", { accountMetaId: "act_2" })], NOW, d, 1);
    expect(calls.alarms).toEqual(["A1"]);
    expect(calls.proposed).toHaveLength(1);
  });
  it("a request already asked for (bigger scope) does not use up the cap", async () => {
    const { d, calls } = deps();
    await actOnDecisions([dec("L1", { scope: "last_ad" }), dec("A1")], NOW, d, 1);
    expect(calls.proposed).toHaveLength(1);
    expect(calls.requests).toEqual(["L1"]);
  });
});

describe("the number is the owner's, not the code's", () => {
  it("starts empty, and an older stored version without it reads as empty", () => {
    expect(DEFAULT_RULES.maxPausesPerRound).toBeNull();
    expect(readRules({ judgeDays: 4 }).maxPausesPerRound).toBeNull();
    expect(readRules({ maxPausesPerRound: 3 }).maxPausesPerRound).toBe(3);
    expect(readRules({ maxPausesPerRound: -1 }).maxPausesPerRound).toBeNull();
    // a bad cap empties the cap alone: the other stored numbers survive
    expect(readRules({ judgeDays: 5, maxPausesPerRound: "3" }).judgeDays).toBe(5);
    expect(readRules({ judgeDays: 5, maxPausesPerRound: 2.5 })).toMatchObject({ judgeDays: 5, maxPausesPerRound: null });
  });
});
