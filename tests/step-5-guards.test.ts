/**
 * v7 · step 5 (D250) — the two silent guards. The pure rule (hours, limits, one crossing and one return, the staff code), the jobs (quiet outside the hours and with no limit typed, one notice per crossing, one on the return, a number
 * that cannot be read judges nothing), and the owner-only door of the settings. The girls' pull guard was cancelled on 13 Dec (D253): a test says its pieces are gone.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, settings: {} as Record<string, unknown>, notices: [] as Record<string, any>[], allowed: true, demo: false, rates: true, writes: 0 }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb(new Date());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => (k in h.settings ? h.settings[k] : null), setSetting: async (k: string, v: unknown) => void (h.settings[k] = v),
  mutateSetting: async (k: string, fn: (cur: unknown) => Promise<{ value: unknown; result: unknown } | null>) => {
    h.writes++;
    const made = await fn(k in h.settings ? h.settings[k] : null);
    if (made) h.settings[k] = made.value;
    return made;
  },
}));
vi.mock("@/server/notify", () => ({
  createNotification: async (n: Record<string, any>) => {
    if (n.key && h.notices.some((x) => x.key === n.key && (x.audience ?? "owner") === (n.audience ?? "owner"))) return { id: n.key, created: false };
    h.notices.push(n);
    return { id: n.key ?? String(h.notices.length), created: true };
  },
}));
vi.mock("@/server/money", () => ({ spendConverter: async () => ({ usd: (r: { spend: unknown }) => ({ usd: h.rates ? { toNumber: () => Number(r.spend) } : null }) }) }));
vi.mock("@/server/auth", async (orig) => ({
  ...(await orig<typeof import("@/server/auth")>()),
  requireCapability: async () => {
    if (!h.allowed) throw new (await import("@/server/auth")).HttpError(403, "للمالك بس");
    return { id: "owner", role: "OWNER", demo: h.demo };
  },
}));

import { DEFAULT_GUARDS, edges, guardSettingsOf, guardStateOf, inWorkingHours, overOf } from "@/core/guards";
import { guardMessages } from "@/jobs/guards";
import { GET, PUT } from "@/app/api/guards/route";

// Amman is UTC+3 in November: 12:00 UTC = 15:00 there, 04:00 UTC = 07:00
const IN = new Date(Date.UTC(2026, 10, 22, 9, 0));
const BEFORE = new Date(Date.UTC(2026, 10, 22, 4, 0));
const DAY = new Date(Date.UTC(2026, 10, 22));
const HOURS = { from: "10:00", until: "18:00" };
const LIMITS = { hours: HOURS, messages: { maxSpendUsd: 100, maxUnanswered: 20, maxFirstReplyMin: 15 } };

describe("pure: settings and hours", () => {
  it("nothing typed = nothing judged; a bad value is «not typed»", () => {
    expect(guardSettingsOf(null)).toEqual(DEFAULT_GUARDS);
    expect(DEFAULT_GUARDS.hours).toBeNull();
    expect(DEFAULT_GUARDS.messages).toEqual({ maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null });
    const s = guardSettingsOf({ hours: { from: "18:00", until: "10:00" }, messages: { maxSpendUsd: -5, maxUnanswered: "x", maxFirstReplyMin: 0 } });
    expect(s.hours).toBeNull();
    expect(s.messages).toEqual({ maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null });
    expect(guardSettingsOf(LIMITS)).toEqual(LIMITS);
  });
  it("working hours are the Amman clock, both ends in; none typed = never", () => {
    expect(inWorkingHours(HOURS, IN)).toBe(true);
    expect(inWorkingHours(HOURS, BEFORE)).toBe(false);
    expect(inWorkingHours(HOURS, new Date(Date.UTC(2026, 10, 22, 7, 0)))).toBe(true);
    expect(inWorkingHours(HOURS, new Date(Date.UTC(2026, 10, 22, 15, 0)))).toBe(true);
    expect(inWorkingHours(HOURS, new Date(Date.UTC(2026, 10, 22, 15, 1)))).toBe(false);
    expect(inWorkingHours(null, IN)).toBe(false);
  });
});

describe("pure: crossing, return, and and return", () => {
  it("a number over its limit; one that cannot be read or has no limit is judged by nothing", () => {
    expect(overOf([{ key: "spend", value: 101, limit: 100 }, { key: "unanswered", value: null, limit: 5 }, { key: "first_reply", value: 99, limit: null }])).toEqual(["spend"]);
    expect(overOf([{ key: "spend", value: 100, limit: 100 }])).toEqual([]);
  });
  it("one crossing, one return, nothing while it stays", () => {
    expect(edges([], ["spend"])).toEqual({ crossed: ["spend"], back: [] });
    expect(edges(["spend"], ["spend"])).toEqual({ crossed: [], back: [] });
    expect(edges(["spend"], [])).toEqual({ crossed: [], back: ["spend"] });
  });
  it("the saved state keeps only what it knows", () => {
    expect(guardStateOf({ messages: ["spend", "junk"], pulls: [3, 3, "x", -1] })).toEqual({ messages: ["spend"] });
    expect(guardStateOf(null)).toEqual({ messages: [] });
  });
});

async function reset() {
  h.settings = {};
  h.notices = [];
  h.allowed = true;
  h.demo = false;
  h.rates = true;
  for (const x of Object.values(h.db)) if (x && typeof x === "object" && "rows" in x) (x as { rows: unknown[] }).rows.length = 0;
}
const campaign = (metaId: string, extra: Record<string, unknown> = {}) => h.db.campaign.create({ data: { metaId, name: `c-${metaId}`, parsedObjective: "MSG", status: "ACTIVE", ...extra } });
const insight = (objectId: string, spend: number) => h.db.insightDaily.create({ data: { level: "campaign", objectId, date: DAY, spend, currency: "USD", source: "api" } });
const replies = (stats: Record<string, unknown>, at = new Date(IN.getTime() - 10 * 60_000)) => h.db.jobRun.create({ data: { job: "replies.sync", slot: String(Math.random()), status: "ok", finishedAt: at, stats } });

describe("the messages guard", () => {
  beforeEach(async () => {
    await reset();
    h.settings["guards.settings"] = LIMITS;
    h.settings["replies.limits"] = { maxUnanswered: 50, maxP50Min: 30, staleHours: 2 };
  });
  it("silent with no hours, outside them, or with no limit typed — and says why", async () => {
    h.settings["guards.settings"] = { ...LIMITS, hours: null };
    expect(await guardMessages(IN)).toMatchObject({ skipped: expect.stringContaining("ساعات الدوام") });
    h.settings["guards.settings"] = LIMITS;
    expect(await guardMessages(BEFORE)).toMatchObject({ skipped: expect.stringContaining("برّا") });
    h.settings["guards.settings"] = { hours: HOURS };
    expect(await guardMessages(IN)).toMatchObject({ skipped: expect.stringContaining("حد") });
    expect(h.notices).toEqual([]);
  });
  it("a run that changed nothing writes nothing (the state is kept only when it moves)", async () => {
    await campaign("m1");
    await insight("m1", 40);
    await replies({ ok: true, unanswered: 3, firstResponseMin: 4 });
    await guardMessages(IN);
    expect(h.settings["guards.state"]).toBeUndefined();
  });
  it("the state is written once when a number crosses, and not again while it stays", async () => {
    await campaign("m1");
    await insight("m1", 500);
    await guardMessages(IN);
    const written = h.writes;
    expect(guardStateOf(h.settings["guards.state"]).messages).toEqual(["spend"]);
    await guardMessages(new Date(IN.getTime() + 60_000));
    const stateWrites = h.settings["guards.state"];
    expect(guardStateOf(stateWrites).messages).toEqual(["spend"]);
    expect(h.notices).toHaveLength(1);
    expect(written).toBeGreaterThan(0);
  });
  it("a limit the owner takes off is dropped from the state in silence — it did not «come back»", async () => {
    await campaign("m1");
    await insight("m1", 500);
    await guardMessages(IN);
    expect(h.notices).toHaveLength(1);
    h.settings["guards.settings"] = { ...LIMITS, messages: { ...LIMITS.messages, maxSpendUsd: null } };
    await guardMessages(new Date(IN.getTime() + 3_600_000));
    expect(h.notices).toHaveLength(1);
    expect(guardStateOf(h.settings["guards.state"]).messages).toEqual([]);
  });
  it("the notice key rolls by the Amman hour and the sentence carries its unit", async () => {
    await campaign("m1");
    await insight("m1", 500);
    await guardMessages(IN);
    expect(h.notices[0]!.key).toBe("guard.msg:over:spend:2026-11-22T12");
    expect(h.notices[0]!.title).toContain("دولار");
  });
  it("under every limit: no word at all", async () => {
    await campaign("m1");
    await insight("m1", 40);
    await replies({ ok: true, unanswered: 3, firstResponseMin: 4 });
    const r = await guardMessages(IN);
    expect(r).toMatchObject({ ok: true, crossed: [], back: [] });
    expect(h.notices).toEqual([]);
  });
  it("the spend crosses: ONE notice; the next run (still over) says nothing; the return says it once", async () => {
    await campaign("m1");
    await campaign("m2");
    await insight("m1", 70);
    await insight("m2", 60);
    expect(await guardMessages(IN)).toMatchObject({ ok: true, crossed: [expect.stringContaining("صرف")] });
    expect(h.notices).toHaveLength(1);
    expect(h.notices[0]).toMatchObject({ audience: "owner", urgency: "orange", kind: "guard.messages" });
    expect(h.notices[0]!.title).toContain("130");
    await guardMessages(new Date(IN.getTime() + 2 * 3_600_000));
    expect(h.notices).toHaveLength(1);
    (h.db.insightDaily as unknown as { rows: Record<string, any>[] }).rows.find((r) => r.objectId === "m2")!.spend = 10;
    await guardMessages(new Date(IN.getTime() + 4 * 3_600_000 - 3_600_000));
    expect(h.notices).toHaveLength(2);
    expect(h.notices[1]).toMatchObject({ urgency: "yellow" });
    expect(h.notices[1]!.title).toContain("رجع");
    expect(guardStateOf(h.settings["guards.state"]).messages).toEqual([]);
  });
  it("the inbox: people waiting and the first answer, from the last good replies run; an old reading is not read", async () => {
    await replies({ ok: true, unanswered: 40, firstResponseMin: 30 });
    const r = await guardMessages(IN);
    expect(r).toMatchObject({ ok: true });
    expect(h.notices.map((n) => n.title).join(" ")).toMatch(/منتظرة/);
    expect(h.notices).toHaveLength(2);
    await reset();
    h.settings["guards.settings"] = LIMITS;
    h.settings["replies.limits"] = { maxUnanswered: 50, maxP50Min: 30, staleHours: 2 };
    await replies({ ok: true, unanswered: 40, firstResponseMin: 30 }, new Date(IN.getTime() - 5 * 3_600_000));
    const old = await guardMessages(IN);
    expect(old).toMatchObject({ ok: true, crossed: [] });
    expect((old as { unread: string[] }).unread.length).toBe(3);
    expect(h.notices).toEqual([]);
  });
  it("a number that cannot be read is never zero and never «back»: a spend with no rate keeps what it was", async () => {
    await campaign("m1");
    await insight("m1", 500);
    await guardMessages(IN);
    expect(h.notices).toHaveLength(1);
    h.rates = false;
    const r = await guardMessages(new Date(IN.getTime() + 3_600_000));
    expect(r).toMatchObject({ ok: true, back: [] });
    expect(h.notices).toHaveLength(1);
    expect(guardStateOf(h.settings["guards.state"]).messages).toEqual(["spend"]);
  });
  it("a campaign that is not a message campaign is not counted", async () => {
    await campaign("w1", { name: "web", parsedObjective: "PURCHASE" });
    await insight("w1", 900);
    expect(await guardMessages(IN)).toMatchObject({ ok: true, crossed: [] });
  });
});

describe("the girls' pull guard is gone (cancelled 13 Dec, D253)", () => {
  it("nothing of it is left in the guards, the worker or the notice kinds", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("src/jobs/guards.ts", "utf8")).not.toMatch(/guardPulls|guard\.pulls/);
    expect(readFileSync("worker/index.ts", "utf8")).not.toContain("guards.pulls");
    expect(readFileSync("src/core/notify-plan.ts", "utf8")).not.toContain("guard.pulls");
    expect(await import("@/core/guards")).not.toHaveProperty("silentStaff");
    expect(guardSettingsOf({ hours: HOURS, messages: LIMITS.messages, pulls: { quietMin: 60 } })).not.toHaveProperty("pulls");
  });
});

describe("the door of the settings", () => {
  beforeEach(reset);
  const put = (b: unknown) => PUT(new Request("http://x.test", { method: "PUT", body: JSON.stringify(b) }));
  it("owner only (both ways), nothing written in the demo", async () => {
    h.allowed = false;
    expect((await GET()).status).toBe(403);
    expect((await put(LIMITS)).status).toBe(403);
    h.allowed = true;
    h.demo = true;
    expect((await put(LIMITS)).status).toBe(409);
    expect(h.settings).toEqual({});
  });
  it("saves what the owner typed; an empty limit stays empty; junk is refused", async () => {
    expect((await put({ hours: HOURS, messages: { maxSpendUsd: null, maxUnanswered: 20, maxFirstReplyMin: null } })).status).toBe(200);
    expect(h.settings["guards.settings"]).toEqual({ hours: HOURS, messages: { maxSpendUsd: null, maxUnanswered: 20, maxFirstReplyMin: null } });
    expect((await put({ ...LIMITS, hours: { from: "18:00", until: "10:00" } })).status).toBe(400);
    expect((await put({ ...LIMITS, messages: { ...LIMITS.messages, maxSpendUsd: 0 } })).status).toBe(400);
    expect((await put({ ...LIMITS, extra: 1 })).status).toBe(400);
    expect((await put({ hours: null, messages: LIMITS.messages })).status).toBe(200);
    expect((await put({ hours: null, messages: LIMITS.messages, pulls: { quietMin: 45 } })).status).toBe(400);
  });
});
