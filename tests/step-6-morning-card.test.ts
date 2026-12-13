/**
 * v7 · step 6 part 2 (D252) — the morning card «اللي صار أمس وبالليل»: built by code from the same figures the morning report reads, «—» for a figure that is not known, «تقدير» said when the order system is stale, the source as data,
 * and kept as a snapshot for the media buyer's home screen: not a run of any task, not on the results board.
 */
import { readFileSync } from "node:fs";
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
vi.mock("@/server/settings", () => ({
  getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null),
  setSetting: async (k: string, v: unknown) => void (h.settings[k] = v),
  mutateSetting: async (k: string, fn: (cur: unknown) => Promise<{ value: unknown } | null>) => {
    const r = await fn(k in h.settings ? h.settings[k] : DEFAULT_HOME_CARDS);
    if (r) h.settings[k] = r.value;
    return r;
  },
}));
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
import { DEFAULT_HOME_CARDS, MORNING_BUILT_BY, homeCardsOf, morningCard } from "@/core/site-cards";
import { buildMorningCard } from "@/jobs/site-cards";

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
  it("the stored snapshot is read back only when well-shaped: a day and at most three cards", () => {
    expect(homeCardsOf(null)).toEqual(DEFAULT_HOME_CARDS);
    expect(homeCardsOf({ morning: { day: "yesterday", cards: [{}] } })).toEqual({ morning: { day: null, cards: [] }, evening: { day: null, cards: [] } });
    expect(homeCardsOf({ morning: { day: "2026-11-22", cards: [1, 2, 3, 4, 5] } }).morning.cards).toHaveLength(3);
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
  });
  it("keeps yesterday's card for the home screen, naming its source; no run of any task is made and no task is needed", async () => {
    await h.db.workflow.create({ data: { ...jobRow("some-task", ["read"], { domain: "ops" }) } });
    const r = await buildMorningCard(NOW);
    expect(r).toMatchObject({ stored: true, day: "2026-11-22" });
    // the day read is the Amman day before today: 22:30 UTC on the 21st is already the 22nd in Amman
    expect(h.asked.map((d) => d.toISOString().slice(0, 10))).toEqual(["2026-11-21"]);
    const kept = homeCardsOf(h.settings["home.cards"]).morning;
    expect(kept.day).toBe("2026-11-22");
    const card = readCards(kept.cards)[0]!;
    expect(card.title).toBe("أرقام أمس");
    expect(card.built_by).toEqual(MORNING_BUILT_BY);
    expect(rows("workflowRun")).toHaveLength(0);
    expect(rows("workflow")).toHaveLength(1);
  });
  it("running again the same day writes nothing new", async () => {
    await buildMorningCard(NOW);
    const first = h.settings["home.cards"];
    h.figures = { ...h.figures, total: { spend: 99, orders: 1, confirmed: 1, mature: 1 } };
    await buildMorningCard(NOW);
    expect(h.settings["home.cards"]).toBe(first);
  });
  it("the next day replaces the card; a stale order system gives a card that says «تقدير»", async () => {
    await buildMorningCard(NOW);
    h.stale = true;
    await buildMorningCard(new Date(NOW.getTime() + 86_400_000));
    const kept = homeCardsOf(h.settings["home.cards"]).morning;
    expect(kept.day).toBe("2026-11-23");
    expect(readCards(kept.cards)[0]!.warn).toContain("تقدير");
  });
});

describe("the worker slot (a source guard, like the other worker tests)", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  const line = worker.split("\n").find((l) => l.includes('runOnce("cards.morning"'))!;
  it("runs once a day from 09:30 to 12:00 Amman with its retries, and needs no task or other setting to run", () => {
    expect(line).toBeDefined();
    expect(line).toContain("t.hour === 9 && t.minute >= 30");
    expect(line).toContain("t.hour < 12");
    expect(line).toContain('JOB_RETRIES["cards.morning"]');
    expect(line).not.toContain("getSetting");
    expect(line).not.toContain("cards.production");
  });
  it("the production card's slot has its retries too", () => {
    expect(worker).toContain('JOB_RETRIES["cards.production"]');
  });
});
