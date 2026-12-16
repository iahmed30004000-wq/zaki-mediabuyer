/**
 * v7 · step 6 part 3 (D256) — the end-of-day card «اللي صار اليوم»: the same figures as the morning card for the day that is ending, kept as a snapshot for the media buyer's home screen next to the morning one (never
 * overwriting it), «—» for a figure that is not known, the source as data, one run a day, nothing on the results board.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>,
  settings: {} as Record<string, unknown>,
  allowed: true,
  demo: false,
  figures: { products: [{}], insights: [{}], total: { spend: 40, orders: 10, confirmed: 5, mature: 10 }, raw: {}, noRate: [] as string[], accountSpend: 40 as number | null },
  stale: false,
  asked: [] as Date[],
  failFigures: false,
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
    const r = await fn(k in h.settings ? h.settings[k] : null);
    if (r) h.settings[k] = r.value;
    return r;
  },
}));
vi.mock("@/jobs/morning-report", () => ({ loadAccountFigures: async (d: Date) => { if (h.failFigures) throw new Error("down"); return (h.asked.push(d), h.figures); } }));
vi.mock("@/lib/source-facts", () => ({ loadSourceFacts: async () => ({ stale: h.stale }) }));
vi.mock("@/core/freshness", () => ({ omsWord: (f: { stale: boolean }) => (f.stale ? "تقدير" : "حقيقي") }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { normalizeCards } from "@/core/result-cards";
import { DEFAULT_HOME_CARDS, EVENING_BUILT_BY, eveningCard, homeCardsOf, morningCard } from "@/core/site-cards";
import { buildEveningCard, buildMorningCard } from "@/jobs/site-cards";
import { JOB_RETRIES } from "@/core/job-slot";

// 19:30 UTC on the 21st is 22:30 on the 21st in Amman
const NOW = new Date(Date.UTC(2026, 10, 21, 19, 30));
const figures = { spend: 40, hasSpendRows: true, hasOrderRows: true, orders: 10, confirmed: 5, mature: 10, estimate: false };

describe("pure: the evening card", () => {
  it("says the same figures as the morning card, under its own key and title", () => {
    const m = morningCard(figures);
    const e = eveningCard(figures);
    expect(e.facts).toEqual(m.facts);
    expect(e.key).toBe("evening:account");
    expect(e.title).toBe("أرقام اليوم لحد هلأ");
    expect(e.key).not.toBe(m.key);
  });
  it("an unknown figure is «—» (no value), an estimate says so; the card passes the check on the way in", () => {
    const c = eveningCard({ ...figures, spend: null, hasSpendRows: true, hasOrderRows: false, estimate: true });
    expect(c.facts?.map((f) => f.value)).toEqual([undefined, undefined, undefined]);
    expect(c.warn).toContain("تقدير");
    expect(normalizeCards([c], EVENING_BUILT_BY)).toHaveLength(1);
  });
  it("the stored value keeps both sets, and a stored value from before has an empty evening", () => {
    expect(homeCardsOf({ morning: { day: "2026-11-21", cards: [1] } })).toEqual({ morning: { day: "2026-11-21", cards: [1] }, evening: { day: null, cards: [] } });
    expect(homeCardsOf({ evening: { day: "bad", cards: [1] } }).evening).toEqual({ day: null, cards: [] });
    expect(homeCardsOf({ evening: { day: "2026-11-21", cards: [1, 2, 3, 4, 5] } }).evening.cards).toHaveLength(3);
    expect(homeCardsOf(null)).toEqual(DEFAULT_HOME_CARDS);
  });
});

describe("the job", () => {
  beforeEach(() => {
    for (const k of Object.keys(h.settings)) delete h.settings[k];
    h.asked.length = 0;
    h.stale = false;
    h.figures = { products: [{}], insights: [{}], total: { spend: 40, orders: 10, confirmed: 5, mature: 10 }, raw: {}, noRate: [], accountSpend: 40 };
  });
  it("reads TODAY's figures (the Amman day), keeps the card with its source, and writes only the evening set", async () => {
    await buildMorningCard(NOW);
    const morningBefore = homeCardsOf(h.settings["home.cards"]).morning;
    h.asked.length = 0;
    expect(await buildEveningCard(NOW)).toMatchObject({ stored: true, day: "2026-11-21" });
    expect(h.asked.map((d) => d.toISOString().slice(0, 10))).toEqual(["2026-11-21"]);
    const kept = homeCardsOf(h.settings["home.cards"]);
    expect(kept.morning).toEqual(morningBefore);
    expect(kept.evening.day).toBe("2026-11-21");
    expect((kept.evening.cards[0] as { built_by: unknown }).built_by).toEqual(EVENING_BUILT_BY);
  });
  it("the Amman day, not the UTC day: 22:30 UTC on the 21st is the 22nd in Amman", async () => {
    await buildEveningCard(new Date(Date.UTC(2026, 10, 21, 22, 30)));
    expect(homeCardsOf(h.settings["home.cards"]).evening.day).toBe("2026-11-22");
  });
  it("the day already kept: a second run reads nothing and writes nothing", async () => {
    await buildEveningCard(NOW);
    h.asked.length = 0;
    const before = JSON.stringify(h.settings["home.cards"]);
    expect(await buildEveningCard(NOW)).toMatchObject({ stored: true, products: 0 });
    expect(h.asked).toHaveLength(0);
    expect(JSON.stringify(h.settings["home.cards"])).toBe(before);
  });
  it("D342 · a build by hand is the day so far: it replaces the day's card, the scheduled build then replaces IT, and a scheduled card is never replaced by another scheduled build", async () => {
    await buildEveningCard(NOW);
    h.figures = { ...h.figures, total: { spend: 55, orders: 12, confirmed: 6, mature: 12 }, accountSpend: 55 };
    expect(await buildEveningCard(NOW)).toMatchObject({ stored: true, products: 0 }); // scheduled twice: the first stays
    expect(homeCardsOf(h.settings["home.cards"]).evening.manual).toBeUndefined();
    await buildEveningCard(NOW, true); // the owner pressed
    const byHand = homeCardsOf(h.settings["home.cards"]).evening;
    expect(byHand.manual).toBe(true);
    expect(JSON.stringify(byHand.cards)).toContain("55");
    h.figures = { ...h.figures, total: { spend: 90, orders: 20, confirmed: 9, mature: 20 }, accountSpend: 90 };
    await buildEveningCard(NOW); // the end of the day: the hand-built card is replaced
    const final = homeCardsOf(h.settings["home.cards"]).evening;
    expect(final.manual).toBeUndefined();
    expect(JSON.stringify(final.cards)).toContain("90");
  });
  it("D342 · a press with no spend row and no order row at all writes nothing (the card on screen stays)", async () => {
    await buildEveningCard(NOW);
    const before = JSON.stringify(h.settings["home.cards"]);
    h.figures = { ...h.figures, products: [], insights: [], accountSpend: 0 };
    expect(await buildEveningCard(NOW, true)).toMatchObject({ stored: false });
    expect(JSON.stringify(h.settings["home.cards"])).toBe(before);
  });
  it("a stale order system makes the card say «تقدير»; no spend row leaves the spend «—», never zero", async () => {
    h.stale = true;
    h.figures = { ...h.figures, insights: [], accountSpend: 0 };
    await buildEveningCard(NOW);
    const c = homeCardsOf(h.settings["home.cards"]).evening.cards[0] as { warn?: string; facts: { label: string; value?: string }[] };
    expect(c.warn).toContain("تقدير");
    expect(c.facts[0]?.value ?? null).toBeNull();
  });
});

describe("a failed run changes nothing", () => {
  beforeEach(() => {
    for (const k of Object.keys(h.settings)) delete h.settings[k];
    h.stale = false;
    h.failFigures = false;
    h.figures = { products: [{}], insights: [{}], total: { spend: 40, orders: 10, confirmed: 5, mature: 10 }, raw: {}, noRate: [], accountSpend: 40 };
  });
  it("figures that cannot be read leave the stored cards exactly as they were", async () => {
    await buildMorningCard(NOW);
    const before = JSON.stringify(h.settings["home.cards"]);
    h.failFigures = true;
    await expect(buildEveningCard(NOW)).rejects.toThrow("down");
    h.failFigures = false;
    expect(JSON.stringify(h.settings["home.cards"])).toBe(before);
  });
  it("a morning card already kept for the same day survives the evening write (the other set is carried over)", async () => {
    await buildMorningCard(NOW);
    const morning = homeCardsOf(h.settings["home.cards"]).morning;
    await buildEveningCard(NOW);
    expect(homeCardsOf(h.settings["home.cards"]).morning).toEqual(morning);
    expect(homeCardsOf(h.settings["home.cards"]).evening.day).toBe("2026-11-21");
  });
  it("two empty reads never share one object", () => {
    const a = homeCardsOf(null);
    a.morning.cards.push(1);
    expect(homeCardsOf(null).morning.cards).toEqual([]);
  });
});

describe("the worker slot (source guard)", () => {
  const worker = readFileSync("worker/index.ts", "utf8");
  it("source guard: runs once a day from 22:15 (after the 22:10 truth run), with retries, and posts nothing to a task", () => {
    const line = worker.split("\n").find((l) => l.includes('runOnce("cards.evening"'))!;
    expect(line).toContain("t.hour === 22 && t.minute >= 15");
    expect(line).toContain("buildEveningCard");
    expect(line).toContain('JOB_RETRIES["cards.evening"]');
    expect(JOB_RETRIES["cards.evening"]).toBeGreaterThan(0);
    expect(line).not.toContain("logRun");
  });
});
