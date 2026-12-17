/** The video verdicts from real numbers: the share of the group's spend, days, real orders and their cost, the bank's wronged count, the keep-min, and the read-only door. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { STARTING_VIDEO_VERDICT } from "@/core/starting-values";
const NOW = new Date("2026-12-16T12:00:00Z");
const s = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  sets: [] as unknown[],
  spend: [] as { objectId: string; currency: string | null; source: string | null; _sum: { spend: number }; _min: { date: Date }; _max: { date: Date } }[],
  orders: [] as { adId: string; _count: { _all: number } }[],
  bank: [] as { productCode: string; videoNumber: string; country: string | null; wrongedTimes: number }[],
  writes: 0,
  caller: { id: "u", role: "OWNER", demo: false },
}));
// the setting starts at the owner's rules (src/core/starting-values.ts) until a test stores its own
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => s.settings[k] ?? (k === "video.verdict" ? STARTING_VIDEO_VERDICT : null) }));
vi.mock("@/jobs/runner", () => ({ lastSuccess: async () => new Date(NOW.getTime() - 3_600_000) }));
vi.mock("@/server/money", () => ({ spendConverter: async () => ({ usd: (r: { spend: unknown }) => ({ usd: { toNumber: () => Number(r.spend) }, missing: null }) }) }));
vi.mock("@/server/db", () => ({
  db: {
    adSet: { findMany: async () => s.sets },
    insightDaily: { groupBy: async () => s.spend },
    attributedOrder: { groupBy: async () => s.orders },
    videoBankItem: { findMany: async () => s.bank },
  },
}));
vi.mock("@/server/auth", async (orig) => ({ ...(await orig<typeof import("@/server/auth")>()), requireCapability: async () => s.caller }));
import { planVideoVerdicts, whyOf } from "@/server/video-verdict-plan";
import { POST } from "@/app/api/videos/verdict/try/route";

import { startingVideoDoc } from "./support/starting-values";
const acting = (keepMin = 2) => ({ rules: startingVideoDoc().rules.map((r) => ({ ...r, mode: "auto" as const })), keepMin });
const day = (d: string) => new Date(`${d}T00:00:00Z`);
const ad = (id: string, n: number, status = "ACTIVE") => ({ metaId: id, name: `KAMA_V${String(n).padStart(3, "0")}_x`, status });
const set = (status: string, ads: ReturnType<typeof ad>[], market = "SY") => ({ metaId: `S-${status}`, name: "مجموعة", status, updatedAt: NOW, campaign: { status: "ACTIVE", parsedMarket: market, metaId: "c1", name: "KAMA SY", objective: "OUTCOME_SALES", parsedObjective: null, productCode: "KAMA", adsets: [{ status }, { status: "ACTIVE" }], account: { metaId: "act_1", market, currency: "USD" } }, ads });
const row = (id: string, usd: number, first: string, last: string) => ({ objectId: id, currency: "USD", source: "meta", _sum: { spend: usd }, _min: { date: day(first) }, _max: { date: day(last) } });

beforeEach(() => Object.assign(s, { settings: {}, sets: [], spend: [], orders: [], bank: [], caller: { id: "u", role: "OWNER", demo: false } }));

describe("planVideoVerdicts", () => {
  it("a running group: a video with a small share after 7 days is wronged and stopped; the others have no verdict", async () => {
    s.sets = [set("ACTIVE", [ad("a1", 1), ad("a2", 2), ad("a3", 3), ad("a4", 4)])];
    s.spend = [row("a1", 40, "2026-12-01", "2026-12-15"), row("a2", 50, "2026-12-01", "2026-12-15"), row("a3", 8, "2026-12-01", "2026-12-15"), row("a4", 2, "2026-12-14", "2026-12-15")];
    s.orders = [{ adId: "a1", _count: { _all: 4 } }];
    const plan = await planVideoVerdicts(NOW);
    const g = plan.groups[0]!;
    expect(g).toMatchObject({ state: "success", tone: "ok", liveVideos: 4, liveAdsInSet: 4, liveSetsInCampaign: 2 });
    const v = Object.fromEntries(g.videos.map((x) => [x.adId, x]));
    expect(v.a3).toMatchObject({ verdict: "wronged", tone: "wronged", stop: true, sharePct: 8 });
    expect(v.a4).toMatchObject({ verdict: null }); // 2% share but only 2 days: the days of grace
    expect(v.a1).toMatchObject({ verdict: null, orders: 4, cpo: 10 });
  });
  it("a stopped group (a month back): small share = wronged, spent and sold nothing = failed, never a stop to carry out", async () => {
    s.sets = [set("PAUSED", [ad("b1", 1, "PAUSED"), ad("b2", 2, "PAUSED"), ad("b3", 3, "PAUSED")])];
    s.spend = [row("b1", 90, "2026-12-01", "2026-12-08"), row("b2", 4, "2026-12-01", "2026-12-08"), row("b3", 30, "2026-12-01", "2026-12-08")];
    s.orders = [{ adId: "b1", _count: { _all: 9 } }];
    const g = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(g).toMatchObject({ state: "failed", tone: "bad" });
    const v = Object.fromEntries(g.videos.map((x) => [x.adId, x]));
    expect(v.b2).toMatchObject({ verdict: "wronged", stop: false });
    expect(v.b3).toMatchObject({ verdict: "failed", tone: "bad", stop: false, live: false });
    expect(v.b1!.verdict).toBeNull();
  });
  it("wronged again after the allowed times is failed for good (the bank's count), and stops", async () => {
    s.sets = [set("ACTIVE", [ad("c1", 1), ad("c2", 2), ad("c3", 3), ad("c4", 4)])];
    s.spend = [row("c1", 40, "2026-12-01", "2026-12-15"), row("c2", 50, "2026-12-01", "2026-12-15"), row("c3", 3, "2026-12-01", "2026-12-15"), row("c4", 40, "2026-12-01", "2026-12-15")];
    s.bank = [{ productCode: "KAMA", videoNumber: "V003", country: "SY", wrongedTimes: 1 }];
    s.orders = [{ adId: "c1", _count: { _all: 1 } }];
    const v = (await planVideoVerdicts(NOW)).groups[0]!.videos.find((x) => x.adId === "c3")!;
    expect(v).toMatchObject({ verdict: "failed", wrongedTimes: 1, stop: true });
  });
  it("a running group never loses its last two live videos: the lowest share stops first and the rest are held", async () => {
    s.settings["video.verdict"] = acting();
    s.sets = [set("ACTIVE", [ad("d1", 1), ad("d2", 2), ad("d3", 3)])];
    s.spend = [row("d1", 94, "2026-12-01", "2026-12-15"), row("d2", 3, "2026-12-01", "2026-12-15"), row("d3", 2, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "d1", _count: { _all: 1 } }];
    const g = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(g.videos.filter((x) => x.stop).map((x) => x.adId)).toEqual(["d3"]);
    expect(g.videos.find((x) => x.adId === "d2")).toMatchObject({ stop: false, stopHeld: true, verdict: "wronged" });
    s.settings["video.verdict"] = acting(0);
    const free = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(free.videos.filter((x) => x.stop)).toHaveLength(2);
  });
  it("no order of the account is tied to any ad: the real orders and the cost are «not known», never zero (so «spent and sold nothing» says nothing)", async () => {
    s.sets = [set("PAUSED", [ad("e1", 1, "PAUSED"), ad("e2", 2, "PAUSED")])];
    s.spend = [row("e1", 60, "2026-12-01", "2026-12-08"), row("e2", 30, "2026-12-01", "2026-12-08")];
    const g = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(g.videos.every((x) => x.orders === null && x.cpo === null && x.verdict === null)).toBe(true);
  });
  it("the owner's own rule is read from the setting (a video with a share under 50% of a stopped group is wronged)", async () => {
    s.settings["video.verdict"] = { rules: [{ id: "mine", name: "مني", enabled: true, when: [{ field: "groupState", op: "eq", value: "failed" }, { field: "sharePct", op: "lt", value: 50 }], result: "failed", stop: false, mode: "show" }], keepMin: 2 };
    s.sets = [set("PAUSED", [ad("f1", 1, "PAUSED"), ad("f2", 2, "PAUSED")])];
    s.spend = [row("f1", 60, "2026-12-01", "2026-12-08"), row("f2", 40, "2026-12-01", "2026-12-08")];
    s.orders = [{ adId: "f1", _count: { _all: 2 } }];
    const g = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(g.videos.find((x) => x.adId === "f2")).toMatchObject({ verdict: "failed", ruleName: "مني" });
    expect(g.videos.find((x) => x.adId === "f1")!.verdict).toBeNull();
  });
  it("a case of a rule in «عارض» is shown as «was going to stop» and never uses up the room of the rules that act", async () => {
    s.sets = [set("ACTIVE", [ad("w1", 1), ad("w2", 2), ad("w3", 3), ad("w4", 4)])];
    s.spend = [row("w1", 85, "2026-12-01", "2026-12-15"), row("w2", 12, "2026-12-01", "2026-12-15"), row("w3", 3, "2026-12-01", "2026-12-15"), row("w4", 3, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "w1", _count: { _all: 1 } }];
    const r = (await planVideoVerdicts(NOW)).groups[0]!.videos; // the default rules: every one in «عارض»
    expect(r.filter((v) => v.stop && v.mode === "show").map((v) => v.adId).sort()).toEqual(["w3", "w4"]);
    expect(r.every((v) => !v.stopHeld)).toBe(true);
  });
  it("an active ad group under a PAUSED campaign is a stopped group (its videos are not live and nothing is stopped)", async () => {
    const g = set("ACTIVE", [ad("h1", 1), ad("h2", 2)]);
    s.sets = [{ ...g, campaign: { ...g.campaign, status: "PAUSED" } }];
    s.spend = [row("h1", 60, "2026-12-01", "2026-12-08"), row("h2", 3, "2026-12-01", "2026-12-08")];
    s.orders = [{ adId: "h1", _count: { _all: 2 } }];
    const r = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(r).toMatchObject({ state: "failed", tone: "bad" });
    expect(r.videos.every((v) => !v.live && !v.stop)).toBe(true);
  });
  it("an ad with no daily numbers has no known spend or share (never zero): a never-run video is not «wronged»", async () => {
    s.sets = [set("PAUSED", [ad("i1", 1, "PAUSED"), ad("i2", 2, "PAUSED")])];
    s.spend = [row("i1", 60, "2026-12-01", "2026-12-08")];
    s.orders = [{ adId: "i1", _count: { _all: 2 } }];
    const v = (await planVideoVerdicts(NOW)).groups[0]!.videos.find((x) => x.adId === "i2")!;
    expect(v).toMatchObject({ spendUsd: null, sharePct: null, days: null, verdict: null });
  });
  it("the bank's wronged count is read under the video's country, or under a row with no country, the larger winning", async () => {
    s.sets = [set("ACTIVE", [ad("j1", 1), ad("j2", 2), ad("j3", 3), ad("j4", 4)])];
    s.spend = [row("j1", 40, "2026-12-01", "2026-12-15"), row("j2", 50, "2026-12-01", "2026-12-15"), row("j3", 3, "2026-12-01", "2026-12-15"), row("j4", 40, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "j1", _count: { _all: 1 } }];
    s.bank = [{ productCode: "KAMA", videoNumber: "V003", country: null, wrongedTimes: 1 }, { productCode: "KAMA", videoNumber: "V003", country: "SY", wrongedTimes: 0 }];
    const v = (await planVideoVerdicts(NOW)).groups[0]!.videos.find((x) => x.adId === "j3")!;
    expect(v).toMatchObject({ wrongedTimes: 1, verdict: "failed" });
  });
  it("a message campaign or an account not in dollars is shown but never marked for a stop, and «sold nothing» is not read there", async () => {
    const g = set("ACTIVE", [ad("m1", 1), ad("m2", 2), ad("m3", 3), ad("m4", 4)]);
    s.spend = [row("m1", 40, "2026-12-01", "2026-12-15"), row("m2", 50, "2026-12-01", "2026-12-15"), row("m3", 4, "2026-12-01", "2026-12-15"), row("m4", 6, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "m1", _count: { _all: 2 } }];
    s.sets = [{ ...g, campaign: { ...g.campaign, name: "KAMA_MSG_SY" } }];
    let r = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(r.heldWhy).toMatch(/رسائل/);
    expect(r.videos.every((v) => !v.stop && v.orders === null)).toBe(true);
    s.sets = [{ ...g, campaign: { ...g.campaign, account: { ...g.campaign.account, currency: "SYP" } } }];
    r = (await planVideoVerdicts(NOW)).groups[0]!;
    expect(r.heldWhy).toMatch(/عملة/);
    expect(r.videos.every((v) => !v.stop)).toBe(true);
    s.sets = [g];
    expect((await planVideoVerdicts(NOW)).groups[0]!.heldWhy).toBeNull();
  });
  it("another product's video name in the group never takes a verdict (its bank count is not this video's)", async () => {
    const g = set("ACTIVE", [ad("p1", 1), ad("p2", 2), ad("p3", 3), { metaId: "p4", name: "OTHER_V004_x", status: "ACTIVE" }]);
    s.sets = [g];
    s.spend = [row("p1", 40, "2026-12-01", "2026-12-15"), row("p2", 50, "2026-12-01", "2026-12-15"), row("p3", 5, "2026-12-01", "2026-12-15"), row("p4", 3, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "p1", _count: { _all: 2 } }];
    const v = (await planVideoVerdicts(NOW)).groups[0]!.videos;
    expect(v.find((x) => x.adId === "p4")).toMatchObject({ verdict: null, stop: false });
    expect(v.find((x) => x.adId === "p3")).toMatchObject({ verdict: "wronged", stop: true });
  });
  it("a video made «failed for good» by the bank's count says so in its rule line", async () => {
    s.sets = [set("ACTIVE", [ad("q1", 1), ad("q2", 2), ad("q3", 3), ad("q4", 4)])];
    s.spend = [row("q1", 40, "2026-12-01", "2026-12-15"), row("q2", 50, "2026-12-01", "2026-12-15"), row("q3", 3, "2026-12-01", "2026-12-15"), row("q4", 40, "2026-12-01", "2026-12-15")];
    s.bank = [{ productCode: "KAMA", videoNumber: "V003", country: "SY", wrongedTimes: 1 }];
    s.orders = [{ adId: "q1", _count: { _all: 1 } }];
    expect((await planVideoVerdicts(NOW)).groups[0]!.videos.find((x) => x.adId === "q3")!.ruleName).toContain("فاشل نهائياً");
  });
  it("«why» says the video's own numbers in plain words", () => {
    expect(whyOf({ sharePct: 8.04, days: 9, orders: 3, cpo: 4.5, spendUsd: 13.5, wrongedTimes: 1 })).toBe("حصته 8% من صرف المجموعة · 9 يوم · 3 طلب بتكلفة $4.5 · انظلم 1 مرة");
    expect(whyOf({ sharePct: null, days: null, orders: 0, cpo: null, spendUsd: 12, wrongedTimes: 0 })).toBe("حصته من الصرف — · أيامه — · صرف $12 وما باع");
    expect(whyOf({ sharePct: 10, days: 2, orders: null, cpo: null, spendUsd: null, wrongedTimes: 0 })).toContain("طلباته —");
  });
});

describe("the door", () => {
  it("is owner only, answers counts and the two layers, and writes nothing", async () => {
    s.settings["video.verdict"] = acting();
    s.sets = [set("ACTIVE", [ad("g1", 1), ad("g2", 2), ad("g3", 3)])];
    s.spend = [row("g1", 90, "2026-12-01", "2026-12-15"), row("g2", 6, "2026-12-01", "2026-12-15"), row("g3", 4, "2026-12-01", "2026-12-15")];
    s.orders = [{ adId: "g1", _count: { _all: 1 } }];
    const r = await POST();
    const body = (await r.json()) as { ok: boolean; counts: { wronged: number; stop: number; stopHeld: number }; groups: { videos: unknown[] }[] };
    expect(body.ok).toBe(true);
    expect(body.counts).toMatchObject({ wronged: 2, stop: 1, stopHeld: 1 });
    expect(body.groups[0]!.videos).toHaveLength(3);
    expect(s.writes).toBe(0);
  });
  it("a demo caller gets 409", async () => {
    s.caller = { id: "u", role: "OWNER", demo: true };
    expect((await POST()).status).toBe(409);
  });
});
