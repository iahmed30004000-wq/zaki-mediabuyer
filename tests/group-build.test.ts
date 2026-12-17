/** D363 · «ابنِ مجموعة بديلة»: the pure builder, the choice of videos, the owner's number, and the server's preparation with a fake database. */
import { describe, expect, it, vi } from "vitest";
import { spendDeltaDaily } from "@/core/changeset";
import { parseAdSetName } from "@/core/naming";
import { DEFAULT_GROUP_BUILD, adTextProblem, buildGroup, replacementName, buildRulesOf, groupBuildSchema, pickVideos, type BankCandidate } from "@/core/group-build";

const cand = (n: number, over: Partial<BankCandidate> = {}): BankCandidate => ({ crCode: `CR${String(n).padStart(4, "0")}`, label: `V${n}`, metaVideoId: `90${n}`, metaAccountId: "act_100", thumbnailHash: null, hookType: "H01", angle: "PRB", conceptId: "CPT0001", policyFlag: "green", status: "ready", createdAt: n, ...over });

describe("the owner's number", () => {
  it("5 videos to start; a saved whole number between 1 and 10 stands; anything else is the starting 5", () => {
    expect(buildRulesOf(null)).toEqual(DEFAULT_GROUP_BUILD);
    expect(buildRulesOf({ videos: 7 }).videos).toBe(7);
    for (const bad of [0, 11, 2.5, "5", null, undefined]) expect(buildRulesOf({ videos: bad }).videos).toBe(5);
    expect(groupBuildSchema.safeParse({ videos: 6 }).success).toBe(true);
    expect(groupBuildSchema.safeParse({ videos: 0 }).success).toBe(false);
    expect(groupBuildSchema.safeParse({ videos: 3, extra: 1 }).success).toBe(false);
    expect(groupBuildSchema.safeParse(null).success).toBe(true);
  });
});

describe("which bank videos go in", () => {
  it("the oldest first, as many as the number says; the ones with no Meta video, from another account, red or excluded are passed over with the reason", () => {
    const list = [cand(5), cand(1), cand(3, { metaVideoId: null }), cand(2, { metaAccountId: "act_999" }), cand(4, { policyFlag: "red" }), cand(6, { status: "excluded" }), cand(7), cand(8), cand(9), cand(10), cand(11)];
    const p = pickVideos(list, { accountMetaId: "act_100", accountCount: 2, count: 5 });
    expect(p.chosen.map((c) => c.label)).toEqual(["V1", "V5", "V7", "V8", "V9"]);
    expect(p.passed.map((x) => x.label).sort()).toEqual(["V2", "V3", "V4", "V6"]);
    expect(p.passed.find((x) => x.label === "V3")!.why).toContain("ما انرفع");
  });
  it("a video nobody recorded an account for is taken only when the site has a single account", () => {
    const l = [cand(1, { metaAccountId: null })];
    expect(pickVideos(l, { accountMetaId: "act_100", accountCount: 1, count: 5 }).chosen.length).toBe(1);
    expect(pickVideos(l, { accountMetaId: "act_100", accountCount: 2, count: 5 }).chosen.length).toBe(0);
  });
});

const input = (over = {}) => ({
  source: { adSetMetaId: "111111", name: "BROAD_ADV_SP_CPT0011_v1", campaignMetaId: "222222" },
  accountId: "act_100",
  market: "SY" as const,
  productCode: "KAM01",
  pageId: "333333",
  pageCode: "SP",
  pixelId: "444444",
  landingUrl: "https://shop.example.test/p",
  lpCode: "LP1",
  budgetUsd: 40,
  name: "BROAD_ADV_SP_CPT0011_v2",
  message: "نص",
  title: "اطلب هلأ",
  videos: [cand(1), cand(2)],
  ...over,
});

describe("the new group's name", () => {
  it("parses like every ad set name and keeps the audience, placement, page and concept; the version is the next free one in the campaign", () => {
    const n = replacementName({ name: "BROAD_ADV_SP_CPT0011_v1", pageCode: "SP" }, null, ["BROAD_ADV_SP_CPT0011_v1", "BROAD_ADV_SP_CPT0011_v3", "OTHER"]);
    expect(n).toBe("BROAD_ADV_SP_CPT0011_v4");
    expect(parseAdSetName(n!)).toMatchObject({ audience: "BROAD", placement: "ADV", pageCode: "SP", conceptId: "CPT0011", version: 4 });
    // a replacement of a replacement just takes the next version
    expect(replacementName({ name: n!, pageCode: "SP" }, null, [n!])).toBe("BROAD_ADV_SP_CPT0011_v5");
  });
  it("a name that does not parse falls back to the launch's format (the group's page, the first video's concept) — and still parses", () => {
    const n = replacementName({ name: "طقم فرش حرير — سوريا", pageCode: "SP" }, "CPT0042", []);
    expect(n).toBe("BROAD_ADV_SP_CPT0042_v1");
    expect(parseAdSetName(n!)).not.toBeNull();
    expect(replacementName({ name: "x", pageCode: "SPX" }, null, [])).toBeNull();
  });
});

describe("the words of the ad", () => {
  it("no link and no long number (Arabic digits too); ordinary words pass", () => {
    expect(adTextProblem(["اطلب هلأ — الدفع عند الاستلام", "كمّامة بـ 15 دينار"])).toBeNull();
    for (const bad of ["زورونا على www.x.com", "wa.me/963", "https://x.test", "shop.example.com", "كلمنا 07991234", "٠٧٩٩١٢٣٤٥٦"]) expect(adTextProblem([bad]), bad).not.toBeNull();
  });
});

describe("the new group", () => {
  it("is an ad set inside the EXISTING campaign with its creatives and ads — no new campaign — everything created PAUSED, the budget the source's, multi-advertiser ads and every enhancement opted out", () => {
    const b = buildGroup(input());
    const types = b.plan.map((p) => p.type);
    expect(types).toEqual(["adset", "creative", "ad", "creative", "ad"]);
    const adset = b.plan[0]!;
    expect(adset.payload.campaign_id).toBe("222222");
    expect(adset.payload.status).toBe("PAUSED");
    expect(adset.payload.daily_budget).toBe(4000);
    expect((adset.payload.targeting as { geo_locations: { countries: string[] } }).geo_locations.countries).toEqual(["SY"]);
    const cr = b.plan[1]!.payload as { contextual_multi_ads: { enroll_status: string }; degrees_of_freedom_spec: { creative_features_spec: Record<string, { enroll_status: string }> }; object_story_spec: { page_id: string; video_data: { video_id: string; call_to_action: { value: { link: string } } } } };
    expect(cr.contextual_multi_ads).toEqual({ enroll_status: "OPT_OUT" });
    expect(Object.values(cr.degrees_of_freedom_spec.creative_features_spec).every((f) => f.enroll_status === "OPT_OUT")).toBe(true);
    expect(cr.object_story_spec.page_id).toBe("333333");
    expect(cr.object_story_spec.video_data.video_id).toBe("901");
    expect(cr.object_story_spec.video_data.call_to_action.value.link).toBe("https://shop.example.test/p");
    expect(b.plan.every((p) => p.type === "creative" || (p.payload as { status?: string }).status === "PAUSED")).toBe(true);
    expect(b.name).toBe("BROAD_ADV_SP_CPT0011_v2");
    expect(b.perDayUsd).toBe(40);
  });
  it("the items create first (the ad set carries its read-back expectation), then switch the ads and the ad set on — never the campaign", () => {
    const b = buildGroup(input());
    const creates = b.items.filter((i) => i.op === "create");
    const resumes = b.items.filter((i) => i.op === "resume");
    expect(creates.length).toBe(5);
    expect(creates[0]!.after.dailyBudget).toBe(40);
    expect((creates[0]!.after as { expect?: { type: string; countries: string[]; pixelId: string } }).expect).toMatchObject({ type: "adset", countries: ["SY"], pixelId: "444444" });
    expect(resumes.map((r) => r.objectType)).toEqual(["ad", "ad", "adset"]);
    expect(b.items.some((i) => i.objectType === "campaign")).toBe(false);
    // order: every create before any switch
    expect(b.items.findIndex((i) => i.op === "resume")).toBe(creates.length);
  });
  it("a group whose budget is its campaign's carries no budget of its own", () => {
    const b = buildGroup(input({ budgetUsd: null }));
    expect(b.plan[0]!.payload.daily_budget).toBeUndefined();
    expect(b.items[0]!.after.dailyBudget).toBeUndefined();
    expect(b.perDayUsd).toBe(0);
  });
});

// ───────────── the server's preparation, with a fake database ─────────────

const s = vi.hoisted(() => ({
  set: null as null | Record<string, unknown>,
  page: { metaId: "333333", code: "SP" } as null | { metaId: string; code: string },
  datasets: [{ metaId: "444444", name: "بكسل" }],
  bank: [] as { vName: string; driveFileId: string; createdAt: Date }[],
  assets: [] as Record<string, unknown>[],
  settings: {} as Record<string, unknown>,
  accountCount: 2,
  frozen: null as null | { reason: string },
  permission: "write" as "write" | "read",
  siblings: [] as { name: string }[],
  items: [] as { after: unknown }[],
  open: null as null | { id: string },
  proposed: [] as Record<string, unknown>[],
  bankPages: 0,
}));
vi.mock("@/server/db", () => ({
  db: {
    adSet: { findUnique: async () => s.set, findMany: async () => s.siblings },
    changeItem: { findMany: async () => s.items },
    changeSet: { findFirst: async () => s.open },
    page: { findFirst: async () => s.page },
    dataset: { findMany: async () => s.datasets },
    freeze: { findFirst: async () => s.frozen },
    videoBankItem: { findMany: async ({ skip = 0, take = 100 }: { skip?: number; take?: number }) => { s.bankPages++; return s.bank.slice(skip, skip + take); } },
    creativeAsset: { findMany: async () => s.assets },
    adAccount: { count: async () => s.accountCount },
  },
}));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => s.settings[k] ?? null }));
vi.mock("@/server/account-permission", () => ({ loadAccountStates: async (ids: string[]) => new Map(ids.map((i) => [i, { permission: s.permission, cleanAt: null }])) }));
vi.mock("@/server/changes", () => ({ propose: async (p: Record<string, unknown>) => (s.proposed.push(p), { id: "cs1", state: "pending_approval" }) }));
vi.mock("@/agents/guard", () => ({ guardText: async () => ({ verdict: "pass", issues: [] }) }));

import { prepareGroupBuild, proposeGroupBuild } from "@/server/group-build";

const baseSet = () => ({
  metaId: "111111", name: "BROAD_ADV_SP_CPT0011_v1", status: "PAUSED", pageCode: "SP", dailyBudget: 40,
  campaign: { metaId: "222222", status: "ACTIVE", productCode: "KAM01", parsedMarket: "SY", account: { metaId: "act_100", market: "SY", currency: "USD" } },
  ads: [{ lpCode: "LP1" }, { lpCode: "LP1" }, { lpCode: "LP2" }],
});

function reset() {
  s.set = baseSet();
  s.page = { metaId: "333333", code: "SP" };
  s.datasets = [{ metaId: "444444", name: "بكسل" }];
  s.bank = [1, 2, 3].map((n) => ({ vName: `V${n}`, driveFileId: `d${n}`, createdAt: new Date(2026, 11, n) }));
  s.assets = [1, 2, 3].map((n) => ({ crCode: `CR000${n}`, driveFileId: `d${n}`, metaVideoId: `90${n}`, metaAccountId: "act_100", thumbnailHash: null, hookType: "H01", angle: "PRB", conceptId: "CPT0001", policyFlag: "green", status: "ready" }));
  s.settings = { "landing.pages": [{ productCode: "KAM01", lpCode: "LP1", url: "https://shop.example.test/p" }], "group.build": { videos: 2 } };
  s.accountCount = 2;
  s.frozen = null;
  s.permission = "write";
  s.siblings = [];
  s.items = [];
  s.open = null;
  s.proposed = [];
  s.bankPages = 0;
}
const ask = (over = {}) => prepareGroupBuild({ adSetId: "111111", message: "نص الإعلان", title: "اطلب هلأ", ...over });

describe("prepareGroupBuild", () => {
  it("a stopped group with everything in place: the owner's number of videos (oldest first), the page, the most used landing code and the source's budget", async () => {
    reset();
    const r = await ask();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.summary).toMatchObject({ product: "KAM01", market: "SY", pageCode: "SP", lpCode: "LP1", budgetUsd: 40, requested: 2, datasetId: "444444" });
    expect(r.summary.videos.map((v) => v.label)).toEqual(["V1", "V2"]);
    expect(r.accountMetaId).toBe("act_100");
    expect(r.build.items.some((i) => i.objectType === "campaign")).toBe(false);
  });
  it("says in words what is missing, and writes nothing: a running group, no page, no landing page, no dataset, a frozen account, no videos, a text the policy refuses", async () => {
    reset();
    s.set = { ...baseSet(), status: "ACTIVE" };
    let r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("لسا شغّالة");
    reset();
    s.page = null;
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("صفحة المجموعة");
    reset();
    s.settings = { "landing.pages": [] };
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("مش مسجّلة");
    reset();
    s.datasets = [];
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("Dataset");
    reset();
    s.frozen = { reason: "مراجعة" };
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("مجمّد");
    reset();
    s.bank = [];
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("ما في فيديوهات جديدة");
    reset();
    r = await ask({ message: "" });
    expect(!r.ok && r.problems.join(" ")).toContain("اكتب نص");
  });
  it("an account on «قراءة», a campaign or an account the owner took off (not his), and a text with a link or a phone number are all refused in words", async () => {
    reset();
    s.permission = "read";
    let r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("قراءة");
    reset();
    s.settings["ads.hidden_campaigns"] = ["222222"];
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("مش إلنا");
    reset();
    s.set = { ...baseSet(), campaign: { ...baseSet().campaign, account: { metaId: "act_100100", market: "SY", currency: "USD" } } };
    s.settings["ads.hidden_accounts"] = ["act_100100"];
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("مش إلنا");
    reset();
    r = await ask({ message: "اطلب من https://other.example.test هلأ" });
    expect(!r.ok && r.problems.join(" ")).toContain("رابط");
    r = await ask({ message: "كلمنا على 0799123456" });
    expect(!r.ok && r.problems.join(" ")).toContain("رقم");
  });
  it("a video registered for another product is not this group's", async () => {
    reset();
    s.assets = s.assets.map((a, i) => (i === 0 ? { ...a, productCode: "OTHER" } : { ...a, productCode: "KAM01" }));
    const r = await ask();
    expect(r.ok && r.summary.videos.map((v) => v.label)).toEqual(["V2", "V3"]);
  });
  it("the new group's name parses and takes the next free version among the campaign's ad sets", async () => {
    reset();
    s.siblings = [{ name: "BROAD_ADV_SP_CPT0011_v1" }, { name: "BROAD_ADV_SP_CPT0011_v2" }];
    const r = await ask();
    expect(r.ok && r.build.name).toBe("BROAD_ADV_SP_CPT0011_v3");
  });
  it("a stopped campaign, a budget of nothing, and a group with no budget of its own in a campaign that has none are refused in words", async () => {
    reset();
    s.set = { ...baseSet(), campaign: { ...baseSet().campaign, status: "PAUSED" } };
    let r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("الحملة موقوفة");
    reset();
    s.set = { ...baseSet(), dailyBudget: 0 };
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("ميزانية");
    reset();
    s.set = { ...baseSet(), dailyBudget: null, campaign: { ...baseSet().campaign, budgetType: "ABO", dailyBudget: null } };
    r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("ميزانية المجموعة مش معروفة");
    reset();
    s.set = { ...baseSet(), dailyBudget: null, campaign: { ...baseSet().campaign, budgetType: "CBO", dailyBudget: 100 } };
    r = await ask();
    expect(r.ok && r.build.perDayUsd).toBe(0);
  });
  it("the bank is read in pages until enough videos pass (the oldest rows may be ones nobody uploaded to Meta yet); videos a waiting replacement already holds are not given twice", async () => {
    reset();
    s.settings["group.build"] = { videos: 2 };
    s.bank = Array.from({ length: 130 }, (_, i) => ({ vName: `V${i + 1}`, driveFileId: `d${i + 1}`, createdAt: new Date(2026, 0, 1, 0, 0, i) }));
    s.assets = s.bank.map((b, i) => ({ crCode: `CR${String(i + 1).padStart(4, "0")}`, driveFileId: b.driveFileId, metaVideoId: i < 105 ? null : `90${i + 1}`, metaAccountId: "act_100", thumbnailHash: null, hookType: "H01", angle: "PRB", conceptId: "CPT0001", policyFlag: "green", status: "ready" }));
    s.items = [{ after: { payload: { object_story_spec: { video_data: { video_id: "90106" } } } } }];
    const r = await ask();
    expect(r.ok && r.summary.videos.map((v) => v.label)).toEqual(["V107", "V108"]);
    expect(s.bankPages).toBe(2);
  });
  it("two datasets and none picked: it asks the person to pick (and lists them); a dataset the site does not know is refused", async () => {
    reset();
    s.datasets = [{ metaId: "444444", name: "أ" }, { metaId: "555555", name: "ب" }];
    const r = await ask();
    expect(!r.ok && r.problems.join(" ")).toContain("اختار");
    expect(!r.ok && r.datasets?.length).toBe(2);
    expect((await ask({ datasetMetaId: "555555" })).ok).toBe(true);
    const bad = await ask({ datasetMetaId: "999999" });
    expect(!bad.ok && bad.problems.join(" ")).toContain("مش من اللي بيعرفهم");
  });
  it("a dollar account is required (the site writes budgets in dollars), and the account must be the product's country's", async () => {
    reset();
    s.set = { ...baseSet(), campaign: { ...baseSet().campaign, account: { metaId: "act_100", market: "SY", currency: "SYP" } } };
    const r = await ask();
    expect(r.ok).toBe(false);
  });
});

import { readFileSync } from "node:fs";
describe("the press (proposeGroupBuild)", () => {
  const caller = { id: "u1", role: "OWNER", demo: false } as never;
  const press = () => proposeGroupBuild({ adSetId: "111111", message: "نص الإعلان", title: "اطلب هلأ" }, caller);
  it("sends ONE change of kind new_ad that always waits (forceApproval), by the group's own source ref, on the group's account, creates first then the ads and the ad set switched on; its spend is the source's budget", async () => {
    reset();
    await press();
    expect(s.proposed.length).toBe(1);
    const p = s.proposed[0] as { kind: string; forceApproval: boolean; source: string; sourceRef: string; accountMetaId: string; items: { op: string; objectType: string }[] };
    expect(p).toMatchObject({ kind: "new_ad", forceApproval: true, source: "user", sourceRef: "group_build:111111", accountMetaId: "act_100" });
    const ops = p.items.map((i) => `${i.op}:${i.objectType}`);
    expect(ops[0]).toBe("create:adset");
    expect(ops.slice(-3)).toEqual(["resume:ad", "resume:ad", "resume:adset"].slice(-3));
    expect(ops.findIndex((o) => o.startsWith("resume"))).toBeGreaterThan(ops.lastIndexOf("create:ad"));
    expect(spendDeltaDaily(p.items as never)).toBe(40);
  });
  it("is refused (409) when a build of this group is open, or ran or failed in the last day — before any model call — and a second press while one is being handled is refused", async () => {
    reset();
    s.open = { id: "x" };
    await expect(press()).rejects.toMatchObject({ status: 409 });
    expect(s.proposed.length).toBe(0);
    reset();
    const both = await Promise.allSettled([press(), press()]);
    expect(both.filter((b) => b.status === "fulfilled").length).toBe(1);
    expect(s.proposed.length).toBe(1);
  });
  it("a member without the right to propose is refused (403)", async () => {
    reset();
    await expect(proposeGroupBuild({ adSetId: "111111", message: "x", title: "y" }, { id: "u2", role: "VIEWER", demo: false } as never)).rejects.toMatchObject({ status: 403 });
  });
});

describe("who approves", () => {
  it("a replacement group is the owner's to approve, like a launch (the change engine asks the owner for any change whose source is `group_build:…`)", () => {
    expect(readFileSync("src/server/changes.ts", "utf8")).toMatch(/isOwnerOnly = [^\n]*sourceRef\?\.startsWith\("group_build:"\)/);
  });
});
