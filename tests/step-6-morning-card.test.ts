/**
 * v7 · step 6 part 2 (D252) — the morning card «أرقام أمس»: built by code from the same figures the morning report reads, «—» for a figure that is not known, «تقدير» said when the order system is stale, the source as data,
 * nothing posted without a named task, and the owner-only door of its setting.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>,
  settings: {} as Record<string, unknown>,
  allowed: true,
  demo: false,
  figures: { products: [{}], insights: [{}], total: { spend: 40, orders: 10, confirmed: 5, mature: 10 }, raw: {}, noRate: [] as string[], accountSpend: 40 as number | null },
  stale: false,
  asked: [] as Date[],
}));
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
vi.mock("@/jobs/morning-report", () => ({ loadAccountFigures: async (d: Date) => (h.asked.push(d), h.figures) }));
vi.mock("@/lib/source-facts", () => ({ loadSourceFacts: async () => ({ stale: h.stale }) }));
vi.mock("@/core/freshness", () => ({ omsWord: (f: { stale: boolean }) => (f.stale ? "تقدير" : "حقيقي") }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { CardsInput, readCards } from "@/core/result-cards";
import { MORNING_BUILT_BY, morningCard, morningSettingsOf } from "@/core/site-cards";
import { postMorningCard } from "@/jobs/site-cards";
import { GET, PUT } from "@/app/api/cards/morning/route";

type Rows = Record<string, any>[];
const rows = (name: "workflow" | "workflowRun"): Rows => (h.db[name] as unknown as { rows: Rows }).rows;
// 22:30 UTC on the 21st is 01:30 on the 22nd in Amman: the UTC date and the Amman date differ, so only the Amman day passes
const NOW = new Date(Date.UTC(2026, 10, 21, 22, 30));
const figures = { spend: 40, hasSpendRows: true, hasOrderRows: true, orders: 10, confirmed: 5, mature: 10, estimate: false };

describe("pure: the morning card", () => {
  it("three facts, each with its source, and it passes the check on the way in", () => {
    const c = morningCard(figures);
    expect(c.facts).toHaveLength(3);
    expect(c.facts!.map((f) => f.label)).toEqual(["الصرف", "مؤكد من الطلبات", "تكلفة المؤكد"]);
    expect(c.facts!.every((f) => f.source)).toBe(true);
    expect(c.facts![1]!.value).toBe("5 من 10");
    expect(c.warn).toBeUndefined();
    expect(CardsInput.safeParse([c]).success).toBe(true);
  });
  it("a spend that is not known is «—» (no value), never zero — and so is the cost that stands on it", () => {
    const c = morningCard({ ...figures, spend: null });
    expect(c.facts![0]!.value).toBeUndefined();
    expect(c.facts![2]!.value).toBeUndefined();
    const none = morningCard({ ...figures, hasSpendRows: false });
    expect(none.facts![0]!.value).toBeUndefined();
  });
  it("a day with no order rows has no orders figure — never «0 من 0»", () => {
    const c = morningCard({ ...figures, hasOrderRows: false, orders: 0, confirmed: 0, mature: 0 });
    expect(c.facts![1]!.value).toBeUndefined();
  });
  it("a day whose orders have not all matured has no cost per confirmed yet", () => {
    const c = morningCard({ ...figures, mature: 4 });
    expect(c.facts![2]!.value).toBe("— (مبدئي)");
  });
  it("a stale order system says «تقدير» in the warning", () => {
    expect(morningCard({ ...figures, estimate: true }).warn).toContain("تقدير");
  });
  it("its settings read only a well-shaped task key", () => {
    expect(morningSettingsOf({ taskKey: "m-card", lowLimit: 5 })).toEqual({ taskKey: "m-card" });
    expect(morningSettingsOf({ taskKey: "has space" })).toEqual({ taskKey: null });
    expect(morningSettingsOf(null)).toEqual({ taskKey: null });
  });
});

async function reset() {
  h.settings = {};
  h.allowed = true;
  h.demo = false;
  h.stale = false;
  h.asked.length = 0;
  h.figures = { products: [{}], insights: [{}], total: { spend: 40, orders: 10, confirmed: 5, mature: 10 }, raw: {}, noRate: [], accountSpend: 40 };
  for (const x of Object.values(h.db)) if (x && typeof x === "object" && "rows" in x) (x as { rows: unknown[] }).rows.length = 0;
}

describe("the job", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("m-card", ["read"], { domain: "ops" }) } });
  });
  it("without a named task nothing is posted and no task is created", async () => {
    expect(await postMorningCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مسمّاة") });
    h.settings["cards.morning"] = { taskKey: "nobody" };
    expect(await postMorningCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مش موجودة") });
    expect(rows("workflowRun")).toHaveLength(0);
    expect(rows("workflow")).toHaveLength(1);
  });
  it("posts yesterday's card as a run of the named task, naming its source; the day is read once, the Amman day before today", async () => {
    h.settings["cards.morning"] = { taskKey: "m-card" };
    const r = await postMorningCard(NOW);
    expect(r).toMatchObject({ posted: true, run: "site.morning:2026-11-22" });
    expect(h.asked.map((d) => d.toISOString().slice(0, 10))).toEqual(["2026-11-21"]);
    const run = rows("workflowRun")[0]!;
    const card = readCards(run.cards)[0]!;
    expect(card.title).toBe("أرقام أمس");
    expect(card.built_by).toEqual(MORNING_BUILT_BY);
  });
  it("running again the same day does not make a second run", async () => {
    h.settings["cards.morning"] = { taskKey: "m-card" };
    await postMorningCard(NOW);
    await postMorningCard(NOW);
    expect(rows("workflowRun")).toHaveLength(1);
  });
  it("a stale order system gives a card that says «تقدير»; a switched-off task gets none", async () => {
    h.settings["cards.morning"] = { taskKey: "m-card" };
    h.stale = true;
    await postMorningCard(NOW);
    expect(readCards(rows("workflowRun")[0]!.cards)[0]!.warn).toContain("تقدير");
    rows("workflowRun").length = 0;
    rows("workflow")[0]!.enabled = false;
    expect(await postMorningCard(NOW)).toMatchObject({ skipped: expect.stringContaining("مطفية") });
    expect(rows("workflowRun")).toHaveLength(0);
  });
});

describe("the door of the setting", () => {
  beforeEach(async () => {
    await reset();
    await h.db.workflow.create({ data: { ...jobRow("m-card", ["read"], { domain: "ops" }) } });
  });
  const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  it("owner only (both ways); nothing written in the demo", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put({ taskKey: "m-card" })).status).toBe(403);
    h.allowed = true;
    h.demo = true;
    expect((await put({ taskKey: "m-card" })).status).toBe(409);
    expect(h.settings).toEqual({});
  });
  it("saves a task that exists; empty is allowed; junk, a task that does not exist and extra fields are refused", async () => {
    expect((await put({ taskKey: "m-card" })).status).toBe(200);
    expect(h.settings["cards.morning"]).toEqual({ taskKey: "m-card" });
    expect((await put({ taskKey: null })).status).toBe(200);
    expect(h.settings["cards.morning"]).toEqual({ taskKey: null });
    expect((await put({ taskKey: "ghost" })).status).toBe(400);
    expect((await put({ taskKey: "has space" })).status).toBe(400);
    expect((await put({ taskKey: "m-card", lowLimit: 5 })).status).toBe(400);
  });
});
