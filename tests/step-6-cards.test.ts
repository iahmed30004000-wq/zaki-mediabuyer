/**
 * v7 · step 6 (D251) — the cards the site builds by code. The production card (the count, who is under the limit, «—» for what the door of «المشهد» has not given), the source as data on every card of site code and on none
 * of an agent's, the job (nothing posted without a named task; never a task created), and the owner-only door of its settings.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown>, allowed: true, demo: false }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb(new Date()));
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/env", () => ({ appOrigin: () => "https://x.test", omsLinked: () => false }));
vi.mock("@/adapters/telegram", () => ({ sendTelegram: async () => undefined, telegramFromEnv: () => null }));
vi.mock("@/server/notify", () => ({ URGENCY_ICON: { red: "r", orange: "o", yellow: "y" }, createNotification: async () => ({}), dispatchNotification: async () => ({}) }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { readCards, normalizeCards, CardsInput, CARD_SOURCES } from "@/core/result-cards";
import { DEFAULT_PRODUCTION, PRODUCTION_BUILT_BY, productionCard, productionSettingsOf } from "@/core/site-cards";
import { postProductionCard } from "@/jobs/site-cards";
import { GET, PUT } from "@/app/api/cards/production/route";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun" | "videoBankItem"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
const NOW = new Date(Date.UTC(2026, 10, 22, 7, 0));

describe("pure: the production card", () => {
  const bank = [{ productCode: "A1", name: "منتج أ", ready: 12 }, { productCode: "B2", name: null, ready: 3 }, { productCode: "C3", name: "منتج ج", ready: 40 }];
  it("three facts at most; the total, who is under the limit, and the shortfall that waits for its door", () => {
    const c = productionCard(bank, 10);
    expect(c.facts).toHaveLength(3);
    expect(c.facts![0]).toMatchObject({ label: "جاهز بالبنك", value: "55" });
    expect(c.facts![1]).toMatchObject({ label: "تحت الحد", value: "1" });
    expect(c.facts![2]).toMatchObject({ label: "ناقص من القطع" });
    expect(c.facts![2]!.value).toBeUndefined();
    expect(c.warn).toBe("B2: 3");
    expect(c.state).toBe("needs_decision");
    expect(CardsInput.safeParse([c]).success).toBe(true);
  });
  it("with no limit typed nobody is under it (the line is «—», never zero) and there is no warning", () => {
    const c = productionCard(bank, null);
    expect(c.facts![1]!.value).toBeUndefined();
    expect(c.warn).toBeUndefined();
    expect(c.state).toBe("fyi");
  });
  it("everybody above the limit: zero under it, said as zero (it was judged)", () => {
    const c = productionCard(bank, 2);
    expect(c.facts![1]!.value).toBe("0");
    expect(c.warn).toBeUndefined();
  });
  it("the warning names the lowest product and counts the rest, in 60 characters", () => {
    const c = productionCard([{ productCode: "X", name: "ا".repeat(70), ready: 1 }, { productCode: "Y", name: "ب", ready: 2 }], 5);
    expect(c.warn!.length).toBeLessThanOrEqual(60);
    expect(productionCard([{ productCode: "X", name: "س", ready: 1 }, { productCode: "Y", name: "ب", ready: 2 }], 5).warn).toBe("س: 1 وغيره");
  });
  it("the settings: nothing typed is nothing; a bad key or limit is dropped", () => {
    expect(productionSettingsOf(null)).toEqual(DEFAULT_PRODUCTION);
    expect(productionSettingsOf({ taskKey: "has space", lowLimit: -3 })).toEqual({ taskKey: null, lowLimit: null });
    expect(productionSettingsOf({ taskKey: "prod.card", lowLimit: 50.9 })).toEqual({ taskKey: "prod.card", lowLimit: 50 });
  });
});

describe("the source of a card, as data", () => {
  it("a card of site code carries its job and its sources; an agent's card carries none", () => {
    const [mine] = normalizeCards([productionCard([], 5)], PRODUCTION_BUILT_BY);
    expect(mine!.built_by).toEqual({ job: "cards.production", from: ["video_bank", "almashhad"] });
    const [theirs] = normalizeCards([productionCard([], 5)]);
    expect(theirs!.built_by).toBeNull();
    expect(readCards([mine]).at(0)!.built_by).toEqual(mine!.built_by);
  });
  it("what is read back keeps only known sources; a card with no good source reads as an agent's", () => {
    const base = { kind: "summary", title: "ت" };
    expect(readCards([{ ...base, built_by: { job: "j", from: ["oms", "junk"] } }])[0]!.built_by).toEqual({ job: "j", from: ["oms"] });
    expect(readCards([{ ...base, built_by: { job: "j", from: ["junk"] } }])[0]!.built_by).toBeNull();
    expect(readCards([{ ...base, built_by: "x" }])[0]!.built_by).toBeNull();
    expect(CARD_SOURCES).toContain("video_bank");
  });
  it("an agent cannot send one: the input schema refuses a built_by", () => {
    expect(CardsInput.safeParse([{ kind: "summary", title: "ت", built_by: { job: "j", from: ["oms"] } }]).success).toBe(false);
  });
});

async function reset() {
  h.settings = {};
  h.allowed = true;
  h.demo = false;
  for (const x of Object.values(h.db)) if (x && typeof x === "object" && "rows" in x) (x as { rows: unknown[] }).rows.length = 0;
}

describe("the job", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("prod-card", ["read"], { domain: "ops" }) } });
    await h.db.videoBankItem.create({ data: { job: "j", vName: "v1", productCode: "A1", status: "ready" } });
    await h.db.videoBankItem.create({ data: { job: "j", vName: "v2", productCode: "A1", status: "ready" } });
    await h.db.videoBankItem.create({ data: { job: "j", vName: "v3", productCode: "A1", status: "bank" } });
    await h.db.videoBankItem.create({ data: { job: "j", vName: "v4", productCode: "B2", status: "ready" } });
  });
  it("without a named task nothing is posted and the run says why; no task is created", async () => {
    expect(await postProductionCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مسمّاة") });
    h.settings["cards.production"] = { taskKey: "nobody", lowLimit: 5 };
    expect(await postProductionCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مش موجودة") });
    expect(rows("workflowRun")).toHaveLength(0);
    expect(rows("workflow")).toHaveLength(1);
  });
  it("a product with NO ready video is counted under the limit (the one most in need), and an archived task gets nothing", async () => {
    await h.db.videoBankItem.create({ data: { job: "j", vName: "v5", productCode: "Z9", status: "bank" } });
    h.settings["cards.production"] = { taskKey: "prod-card", lowLimit: 2 };
    await postProductionCard(NOW);
    const card = readCards(rows("workflowRun")[0]!.cards)[0]!;
    expect(card.facts[1]!.value).toBe("2");
    expect(card.warn).toBe("Z9: 0 وغيره");
    rows("workflowRun").length = 0;
    rows("workflow")[0]!.archivedAt = new Date();
    expect(await postProductionCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مؤرشفة") });
    expect(rows("workflowRun")).toHaveLength(0);
  });
  it("a site call with cards and no source is refused; a non-site call ignores a source", async () => {
    const { logRun } = await import("@/server/workflows");
    const card = productionCard([], 5);
    await expect(logRun({ job: "prod-card", ref: "x1", cards: [card] }, { type: "system", id: "t" }, "worker", NOW, { site: true })).rejects.toThrow(/مصدرها/);
    await logRun({ job: "prod-card", ref: "x2", cards: [card] }, { type: "user", id: "u1" }, "ui", NOW, { builtBy: PRODUCTION_BUILT_BY });
    expect(readCards(rows("workflowRun").find((r) => r.ref === "x2")!.cards)[0]!.built_by).toBeNull();
  });
  it("a task the owner switched off gets nothing", async () => {
    h.settings["cards.production"] = { taskKey: "prod-card", lowLimit: 2 };
    rows("workflow")[0]!.enabled = false;
    expect(await postProductionCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مطفية") });
    expect(rows("workflowRun")).toHaveLength(0);
  });
  it("posts one card to the named task, from the READY videos only, with its source; the same day again is the same run", async () => {
    h.settings["cards.production"] = { taskKey: "prod-card", lowLimit: 2 };
    expect(await postProductionCard(NOW)).toMatchObject({ posted: true, products: 2 });
    const run = rows("workflowRun")[0]!;
    expect(run.ref).toBe("site.production:2026-11-22");
    const cards = readCards(run.cards);
    expect(cards).toHaveLength(1);
    expect(cards[0]!.facts[0]).toMatchObject({ label: "جاهز بالبنك", value: "3" });
    expect(cards[0]!.facts[1]).toMatchObject({ value: "1" });
    expect(cards[0]!.built_by).toEqual(PRODUCTION_BUILT_BY);
    await postProductionCard(new Date(NOW.getTime() + 3_600_000));
    expect(rows("workflowRun")).toHaveLength(1);
  });
});

describe("the door of the settings", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("prod-card", ["read"], { domain: "ops" }) } });
  });
  const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  it("owner only (both ways); nothing written in the demo", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put({ taskKey: "prod-card", lowLimit: 5 })).status).toBe(403);
    h.allowed = true;
    h.demo = true;
    expect((await put({ taskKey: "prod-card", lowLimit: 5 })).status).toBe(409);
    expect(h.settings).toEqual({});
  });
  it("saves a task that exists and a limit; both may be empty; junk and a task that does not exist are refused", async () => {
    expect((await put({ taskKey: "prod-card", lowLimit: 5 })).status).toBe(200);
    expect(h.settings["cards.production"]).toEqual({ taskKey: "prod-card", lowLimit: 5 });
    expect((await put({ taskKey: null, lowLimit: null })).status).toBe(200);
    expect(h.settings["cards.production"]).toEqual({ taskKey: null, lowLimit: null });
    expect((await put({ taskKey: "ghost", lowLimit: 5 })).status).toBe(400);
    expect((await put({ taskKey: "has space", lowLimit: 5 })).status).toBe(400);
    expect((await put({ taskKey: "prod-card", lowLimit: 0 })).status).toBe(400);
    expect((await put({ taskKey: "prod-card", lowLimit: 5, extra: 1 })).status).toBe(400);
  });
});
