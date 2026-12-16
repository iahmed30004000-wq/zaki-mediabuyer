/** The three modes of a rule: عارض · تنفيذي بزر تأكيد · تنفيذي. A mode can only narrow what the gate allows; spending never runs by itself; a rule he has not set keeps doing what it does today. */
import { describe, expect, it } from "vitest";
import { RULE_DEFS, RULE_KEYS, RULE_MODES, effectiveMode, effectiveOfKey, parseRuleModes, routeUnderMode, ruleModesSchema, type Route } from "@/core/rule-mode";
import type { NightRule, NightDecision } from "@/core/rulebook";
import { actOnDecisions, type ActDeps } from "@/jobs/night-round";

describe("the registry and the stored choices", () => {
  it("every night rule and every group rule the site has is in the registry, each with its words", () => {
    const night: NightRule[] = ["adset_above_breakeven", "adset_revert", "adset_revert_pause", "group_revert", "group_stop", "ad_spend_no_sale", "ad_spend_one_sale", "ad_days_above", "high_return"];
    for (const k of night) expect(RULE_KEYS, k).toContain(k);
    for (const k of ["group_raise", "group_replace", "scale"]) expect(RULE_KEYS).toContain(k);
    for (const d of RULE_DEFS) expect([d.title, d.what].every((t) => t.length > 3)).toBe(true);
  });
  it("only the rules that raise spend or create are marked as spending", () => {
    expect(RULE_DEFS.filter((d) => d.spends).map((d) => d.key).sort()).toEqual(["group_raise", "group_replace", "scale"]);
  });
  it("reads safely: a rule the site does not have, a word that is not a mode, a list or a string are dropped; nothing stored = as today", () => {
    expect(parseRuleModes(null)).toEqual({});
    expect(parseRuleModes([["scale", "show"]])).toEqual({});
    expect(parseRuleModes({ scale: "show", group_stop: "confirm", ad_spend_no_sale: "auto", bogus: "show", group_raise: "banana" })).toEqual({ scale: "show", group_stop: "confirm", ad_spend_no_sale: "auto" });
  });
  it("the door is strict and takes null (back to today)", () => {
    expect(ruleModesSchema.safeParse(null).success).toBe(true);
    expect(ruleModesSchema.safeParse({ scale: "confirm" }).success).toBe(true);
    expect(ruleModesSchema.safeParse({ bogus: "show" }).success).toBe(false);
    expect(ruleModesSchema.safeParse({ scale: "maybe" }).success).toBe(false);
  });
});

describe("the effective mode", () => {
  it("no choice is today's behaviour, untouched", () => {
    expect(effectiveMode(undefined, false)).toMatchObject({ mode: null, clamped: false });
    expect(effectiveOfKey("scale", {})).toMatchObject({ mode: null });
  });
  it("«تنفيذي» on a rule that spends or creates is carried out as «بزر تأكيد», and says so", () => {
    expect(effectiveMode("auto", true)).toMatchObject({ mode: "confirm", clamped: true });
    expect(effectiveOfKey("group_raise", { group_raise: "auto" })).toMatchObject({ mode: "confirm", clamped: true });
    expect(effectiveOfKey("group_stop", { group_stop: "auto" })).toMatchObject({ mode: "auto", clamped: false });
    for (const m of RULE_MODES) if (m !== "auto") expect(effectiveMode(m, true).mode).toBe(m);
  });
});

describe("a mode only narrows the gate's route", () => {
  const routes: Route[] = ["propose", "request", "alarm"];
  it("عارض: always an alarm-only (tells), whatever the gate said", () => {
    for (const r of routes) for (const a of ["pause", "reduce"] as const) expect(routeUnderMode(r, "show", a).route).toBe("alarm");
  });
  it("بزر تأكيد: a pause the gate would do by itself becomes a request; a request or an alarm stays; a cut waits for approval", () => {
    expect(routeUnderMode("propose", "confirm", "pause")).toEqual({ route: "request", waits: false });
    expect(routeUnderMode("request", "confirm", "pause")).toEqual({ route: "request", waits: false });
    expect(routeUnderMode("alarm", "confirm", "pause")).toEqual({ route: "alarm", waits: false });
    expect(routeUnderMode("propose", "confirm", "reduce")).toEqual({ route: "propose", waits: true });
  });
  it("تنفيذي and no choice: the gate's own answer", () => {
    for (const r of routes) for (const a of ["pause", "reduce"] as const) {
      expect(routeUnderMode(r, "auto", a)).toEqual({ route: r, waits: false });
      expect(routeUnderMode(r, null, a)).toEqual({ route: r, waits: false });
    }
  });
});

// ───────────── through the night round's own door ─────────────
const NOW = new Date("2026-12-16T21:30:00Z");
const dec = (o: Partial<NightDecision> = {}): NightDecision => ({ rule: "ad_spend_no_sale", level: "ad", targetId: "AD1", accountMetaId: "act_1", action: "pause", reasonCode: "S01", sentence: "اقتراح توقيف الإعلان X.", scope: "ad", name: "X", ...o });
function deps(modes: Record<string, "show" | "confirm" | "auto">, account: "auto" | "manual" = "auto") {
  const calls = { proposed: [] as Record<string, unknown>[], alarms: [] as string[], requests: [] as string[], runs: [] as string[], shown: [] as [string, number][] };
  const d = {
    modes: async () => (account === "manual" ? { act_1: "manual" as const } : {}),
    accounts: async () => [{ metaId: "act_1", name: "حساب", dailyCap: 100 }],
    recent: async () => false,
    propose: (async (p: Record<string, unknown>) => (calls.proposed.push(p), { id: "cs1", state: "executed" })) as unknown as ActDeps["propose"],
    items: async () => [{ op: "pause", objectType: "ad", objectId: "AD1", before: { status: "ACTIVE" }, after: { status: "PAUSED" } }],
    logRun: async (x: NightDecision, action: string) => void calls.runs.push(`${x.targetId}:${action}`),
    alarm: async (x: NightDecision) => void calls.alarms.push(x.targetId),
    alarmAlert: async () => undefined,
    request: async (x: NightDecision) => (calls.requests.push(x.targetId), { created: true }),
    notice: async () => undefined,
    explain: async () => null,
    ruleModes: async () => modes,
    shown: async (rule: string, n: number) => void calls.shown.push([rule, n]),
  } as unknown as ActDeps;
  return { d, calls };
}

describe("the night round honours each rule's mode", () => {
  it("no choice: exactly today's (one of several ads is paused by the site)", async () => {
    const { d, calls } = deps({});
    expect(await actOnDecisions([dec()], NOW, d)).toMatchObject({ changes: 1, requests: 0, alarms: 0, shown: 0 });
    expect(calls.proposed).toHaveLength(1);
    expect(calls.proposed[0]).not.toHaveProperty("forceApproval");
  });
  it("عارض: nothing is prepared, asked or proposed; the case is logged «shown» and told once for the rule", async () => {
    const { d, calls } = deps({ ad_spend_no_sale: "show" });
    const r = await actOnDecisions([dec(), dec({ targetId: "AD2" })], NOW, d);
    expect(r).toMatchObject({ changes: 0, requests: 0, alarms: 0, shown: 2 });
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toEqual([]);
    expect(calls.runs).toEqual(["AD1:shown", "AD2:shown"]);
    expect(calls.shown).toEqual([["ad_spend_no_sale", 2]]);
  });
  it("بزر تأكيد: the pause is a request the owner presses (even for one ad of several); a cut waits for approval", async () => {
    const { d, calls } = deps({ ad_spend_no_sale: "confirm", adset_revert: "confirm" });
    const r = await actOnDecisions([dec(), dec({ rule: "adset_revert", level: "adset", targetId: "AS1", action: "reduce", scope: undefined })], NOW, d);
    expect(calls.requests).toEqual(["AD1"]);
    expect(r).toMatchObject({ requests: 1, changes: 1 });
    expect(calls.proposed[0]).toMatchObject({ forceApproval: true, kind: "safety_reduce" });
  });
  it("تنفيذي: the gate's own answer (the account's choice still counts: a «يدوي» account stays an alarm)", async () => {
    const auto = deps({ ad_spend_no_sale: "auto" });
    await actOnDecisions([dec()], NOW, auto.d);
    expect(auto.calls.proposed).toHaveLength(1);
    const manual = deps({ ad_spend_no_sale: "auto" }, "manual");
    await actOnDecisions([dec()], NOW, manual.d);
    expect(manual.calls.alarms).toEqual(["AD1"]);
    expect(manual.calls.proposed).toEqual([]);
  });
  it("«بزر تأكيد» on a «يدوي» account is still an alarm: a mode never widens what the account allows", async () => {
    const { d, calls } = deps({ ad_spend_no_sale: "confirm" }, "manual");
    await actOnDecisions([dec()], NOW, d);
    expect(calls.alarms).toEqual(["AD1"]);
    expect(calls.requests).toEqual([]);
  });
  it("«عارض» logs a case once per day, and the room of a round is not used up by cases of a rule in «عارض»", async () => {
    const { d, calls } = deps({ ad_spend_no_sale: "show" });
    await actOnDecisions([dec()], NOW, d);
    expect(calls.runs).toEqual(["AD1:shown"]);
  });
  it("a round opens at most 40 requests for single ads in «بزر تأكيد» (the owner's inbox is not filled by one night); the rest wait", async () => {
    const { d, calls } = deps({ ad_spend_no_sale: "confirm" });
    const many = Array.from({ length: 45 }, (_, i) => dec({ targetId: `AD${i}` }));
    const r = await actOnDecisions(many, NOW, d);
    expect(calls.requests).toHaveLength(40);
    expect(r).toMatchObject({ requests: 40, skipped: 5 });
  });
  it("a rule that carries its own mode (one the owner wrote) wins over the saved map, and one rule's mode never touches another's", async () => {
    const { d, calls } = deps({ video_verdict: "auto" } as never);
    await actOnDecisions([dec({ rule: "video_verdict", mode: "show" }), dec({ targetId: "AD3" })], NOW, d);
    expect(calls.runs).toContain("AD1:shown");
    expect(calls.proposed).toHaveLength(1); // AD3 (ad_spend_no_sale, no choice) is as today
  });
});
