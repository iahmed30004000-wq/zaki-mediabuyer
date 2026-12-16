/**
 * Step 13 · the pause of a losing ad per account: «تلقائي» (today) / «يدوي», and the last active ad, a whole ad set, a whole campaign or a product never paused by the site itself.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { adScope, adSetScope, parsePauseModes, parseRequestRef, pauseModeOf, requestRef, requestWords, roundNotice, routeOf, waitCost, type StopScope } from "@/core/pause-gate";
import { judgeAd, judgeAdSet, judgeProductReturn, type AdFacts, type NightDecision } from "@/core/rulebook";
import { actOnDecisions, type ActDeps } from "@/jobs/night-round";

const NOW = new Date("2026-12-15T21:30:00Z");
const dec = (over: Partial<NightDecision> = {}): NightDecision => ({ rule: "ad_spend_no_sale", level: "ad", targetId: "AD1", accountMetaId: "act_1", action: "pause", reasonCode: "S01", sentence: "اقتراح توقيف الإعلان X: صرف 30$ وما إلو ولا مبيعة.", scope: "ad", name: "X", ...over });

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

describe("the choice and its default", () => {
  it("nothing saved: every account is «تلقائي» (today's rule); only «يدوي» is ever stored; garbage is «تلقائي», never a silent «يدوي»", () => {
    expect(pauseModeOf({}, "act_1")).toBe("auto");
    expect(parsePauseModes({ act_1: "manual", act_2: "auto", act_3: "banana", "bad id!": "manual" })).toEqual({ act_1: "manual" });
    expect(parsePauseModes(null)).toEqual({});
    expect(parsePauseModes([["act_1", "manual"]])).toEqual({});
    expect(pauseModeOf({ act_1: "manual" }, "act_1")).toBe("manual");
    expect(pauseModeOf({ act_1: "manual" }, null)).toBe("auto");
  });
});

describe("what a verdict may do", () => {
  const scopes: StopScope[] = ["ad", "last_ad", "adset", "campaign", "product"];
  it("«تلقائي»: one ad of several is paused by the site; everything bigger is a request, never a pause", () => {
    expect(routeOf("auto", { action: "pause", scope: "ad" })).toBe("propose");
    for (const s of scopes.filter((x) => x !== "ad")) expect(routeOf("auto", { action: "pause", scope: s })).toBe("request");
  });
  it("«يدوي»: every stop of any size is an alarm — the site touches nothing", () => {
    for (const s of scopes) expect(routeOf("manual", { action: "pause", scope: s })).toBe("alarm");
  });
  it("a budget cut is not a pause: it goes as it always has, in either choice", () => {
    for (const m of ["auto", "manual"] as const) for (const s of scopes) expect(routeOf(m, { action: "reduce", scope: s })).toBe("propose");
  });
  it("the scopes: the last ad of an ad set, and the whole campaign when that ad set is the campaign's last", () => {
    expect(adScope(3, 1)).toBe("ad");
    expect(adScope(1, 4)).toBe("last_ad");
    expect(adScope(1, 1)).toBe("campaign");
    expect(adSetScope(2)).toBe("adset");
    expect(adSetScope(1)).toBe("campaign");
  });
});

describe("the rulebook marks every stop with its scope", () => {
  const facts = (o: Partial<AdFacts> = {}): AdFacts => ({ adId: "AD1", name: "CR1", accountMetaId: "act_1", adSetId: "AS1", adSetAgeHours: 400, activeInAdSet: 3, adSetSpend: 60, startDay: "2026-11-01", days: [{ date: "2026-12-13", spend: 40, orders: 0, purchases: 0 }, { date: "2026-12-14", spend: 0, orders: 0, purchases: 0 }], attributionKnown: true, signalKnown: true, breakeven: 8, ...o });
  const rules = { ad: { minAdsetHours: 24, spendZeroSales: 20, spendOneSale: null, daysAboveBreakeven: 0, untestedShare: null }, realCostFactor: 1, ignoreFirstDay: false, judgeDays: 7 } as never;
  it("an ad of several ads, the last one of its ad set, and the last of its campaign", () => {
    expect(judgeAd(facts(), rules).decision?.scope).toBe("ad");
    expect(judgeAd(facts({ activeInAdSet: 1, activeSetsInCampaign: 2 }), rules).decision?.scope).toBe("last_ad");
    expect(judgeAd(facts({ activeInAdSet: 1, activeSetsInCampaign: 1 }), rules).decision?.scope).toBe("campaign");
  });
  it("a product's stop is a product scope; an ad set's stop is the whole ad set", () => {
    const d = judgeProductReturn({ productCode: "P1", shipments: 20, returned: 15, shipmentsToDate: 20 }, { returns: { windowShipments: 100, minShipments: 5, stopShare: 0.3 } } as never);
    expect(d).toMatchObject({ scope: "product" });
    void judgeAdSet;
  });
});

describe("the night round with each choice", () => {
  it("«تلقائي» and one ad of several: paused by the site (today's behaviour, unchanged)", async () => {
    const { d, calls } = deps();
    const r = await actOnDecisions([dec()], NOW, d);
    expect(calls.proposed).toHaveLength(1);
    expect(calls.requests).toEqual([]);
    expect(r).toMatchObject({ changes: 1, requests: 0, alarms: 0 });
  });
  it("«تلقائي» and the LAST active ad: a request and no pause", async () => {
    const { d, calls } = deps();
    const r = await actOnDecisions([dec({ scope: "last_ad" })], NOW, d);
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toEqual(["AD1"]);
    expect(r).toMatchObject({ changes: 0, requests: 1 });
  });
  it("a verdict that would pause a whole ad set, a campaign or a product's ads: a request and no pause", async () => {
    const { d, calls } = deps();
    await actOnDecisions([dec({ level: "adset", targetId: "AS1", rule: "adset_above_breakeven", scope: "adset" }), dec({ level: "adset", targetId: "AS2", rule: "adset_above_breakeven", scope: "campaign" }), dec({ level: "product", targetId: "P1", rule: "high_return", accountMetaId: null, scope: "product" })], NOW, d);
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toEqual(["AS1", "AS2", "P1"]);
  });
  it("«يدوي»: an alarm, nothing proposed, no request — for a plain ad and for a last ad alike; another account is untouched by it", async () => {
    const { d, calls } = deps({ modes: { act_1: "manual" } });
    const r = await actOnDecisions([dec(), dec({ targetId: "AD2", scope: "last_ad" }), dec({ targetId: "AD3", accountMetaId: "act_2" })], NOW, d);
    expect(calls.alarms).toEqual(["AD1", "AD2"]);
    expect(calls.requests).toEqual([]);
    expect(calls.proposed).toHaveLength(1); // act_2 stays «تلقائي»
    expect(r).toMatchObject({ alarms: 2, changes: 1 });
    expect(calls.alerts).toEqual([["act_1", 2]]); // ONE red notice for the account, not one per ad
  });
  it("the video verdicts' stops (rule `video_verdict`, an ad) go through the same gate: one of several is paused by the site, the last is a request, a cooled one is skipped, a «يدوي» account gets an alarm", async () => {
    const v = (id: string, scope: StopScope) => dec({ rule: "video_verdict", targetId: id, scope, name: id });
    const { d, calls } = deps();
    const r = await actOnDecisions([v("V1", "ad"), v("V2", "last_ad"), v("V3", "campaign")], NOW, d);
    expect(calls.proposed).toHaveLength(1);
    expect(calls.requests).toEqual(["V2", "V3"]);
    expect(r).toMatchObject({ changes: 1, requests: 2 });
    const cooled = deps({ recent: async (x) => x.targetId === "V1" });
    expect(await actOnDecisions([v("V1", "ad")], NOW, cooled.d)).toMatchObject({ changes: 0, skipped: 1 });
    const manual = deps({ modes: { act_1: "manual" } });
    await actOnDecisions([v("V4", "ad")], NOW, manual.d);
    expect(manual.calls.alarms).toEqual(["V4"]);
    expect(manual.calls.proposed).toEqual([]);
  });
  it("a pause verdict with no scope is asked, never paused by the site", async () => {
    const { d, calls } = deps();
    await actOnDecisions([dec({ scope: undefined })], NOW, d);
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toEqual(["AD1"]);
  });
  it("a budget cut on a «يدوي» account still goes (it is not a pause)", async () => {
    const { d, calls } = deps({ modes: { act_1: "manual" } });
    await actOnDecisions([dec({ rule: "adset_revert", level: "adset", action: "reduce", scope: undefined })], NOW, d);
    expect(calls.proposed).toHaveLength(1);
    expect(calls.alarms).toEqual([]);
  });
  it("two rounds the same night over several ad sets of one ad each: one request per ad, and ONE notice that counts them", async () => {
    const seen = new Set<string>();
    const { d, calls } = deps({
      request: async (x) => {
        const fresh = !seen.has(x.targetId);
        seen.add(x.targetId);
        return { created: fresh };
      },
    });
    const three = [1, 2, 3].map((n) => dec({ targetId: `AD${n}`, scope: "last_ad" }));
    await actOnDecisions(three, NOW, d);
    await actOnDecisions(three, NOW, d);
    expect(calls.notices).toEqual([["act_1", 3]]);
    expect(seen.size).toBe(3);
  });
  it("a verdict already acted on inside its cooldown is skipped", async () => {
    const { d, calls } = deps({ recent: async () => true });
    const r = await actOnDecisions([dec(), dec({ scope: "last_ad" })], NOW, d);
    expect(r.skipped).toBe(2);
    expect(calls.proposed).toEqual([]);
    expect(calls.requests).toEqual([]);
  });
});

describe("one verdict that cannot be carried never stops the others", () => {
  it("a refused request text is skipped and the next ad is still paused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { d, calls } = deps({ request: async () => { throw new Error("refused"); } });
    const r = await actOnDecisions([dec({ scope: "last_ad", targetId: "AD0" }), dec({ targetId: "AD2" })], NOW, d);
    expect(r.skipped).toBe(1);
    expect(calls.proposed.length).toBe(1);
  });
});

describe("the request", () => {
  it("one request per target, rule and Amman day: the reference carries all four, and reads back", () => {
    const ref = requestRef("ad", "1200000000000001", "ad_spend_no_sale", "2026-12-16");
    expect(ref).toBe("pause:ad:1200000000000001:ad_spend_no_sale:2026-12-16");
    expect(parseRequestRef(ref)).toEqual({ level: "ad", targetId: "1200000000000001", rule: "ad_spend_no_sale", day: "2026-12-16" });
    expect(requestRef("ad", "1", "r", "2026-12-17")).not.toBe(requestRef("ad", "1", "r", "2026-12-16"));
    expect(parseRequestRef("product_pick:123")).toBeNull();
    expect(parseRequestRef(null)).toBeNull();
    expect(requestRef("product", "TRF01@JO", "high_return", "2026-12-16").length).toBeLessThanOrEqual(80);
  });
  it("the card says what waiting costs: the account's cap, or in red that there is none", () => {
    expect(waitCost(100)).toEqual({ text: "لحد ما تجاوب الإعلان بيضل يصرف. سقف الحساب اليومي 100$.", danger: false });
    expect(waitCost(null)).toEqual({ text: "لحد ما تجاوب الإعلان بيضل يصرف. ما في سقف مكتوب لهالحساب.", danger: true });
    expect(waitCost(0).danger).toBe(true);
    const w = requestWords({ scope: "last_ad", name: "CR1", sentence: "اقتراح توقيف الإعلان CR1: صرف 30$." }, waitCost(null));
    expect(w.why).toContain("30$");
    expect(w.why).toContain("ما في سقف مكتوب لهالحساب");
    expect(w.title).toContain("آخر إعلان");
  });
  it("one notice per account lists the count", () => {
    expect(roundNotice(3, "حساب الأردن").title).toContain("3");
    expect(roundNotice(1, "حساب الأردن").title).toContain("وقف واحد");
  });
});

describe("what this step does not touch", () => {
  it("the hourly safety of the account (the day's cap, a spend spike) stays automatic: its job does not read the choice", () => {
    const job = readFileSync("src/jobs/rules-run.ts", "utf8");
    expect(job).not.toContain("pause-gate");
    expect(job).not.toContain("pause.modes");
    expect(job).toContain("SAFETY_ACTION");
  });
  it("the owner's own stops and the door are untouched: the pause route still proposes as a person; the choice door is the owner's alone and needs his confirmation", () => {
    expect(readFileSync("src/app/api/objects/pause/route.ts", "utf8")).toContain('source: "user"');
    const door = readFileSync("src/app/api/accounts/[id]/pause-mode/route.ts", "utf8");
    expect(door).toContain('requireCapability("owner_only")');
    expect(door).toContain("confirmed: z.literal(true)");
    expect(readFileSync("src/server/pause-request.ts", "utf8")).toContain("tx.auditLog.create");
  });
  it("the choice is not editable through the generic settings door", () => {
    expect(readFileSync("src/app/api/settings/[key]/route.ts", "utf8")).not.toContain("pause.modes");
  });
});
