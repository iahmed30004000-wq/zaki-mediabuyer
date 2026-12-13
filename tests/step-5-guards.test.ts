/**
 * v7 · step 5 (D250) — the two silent guards. The pure rule (hours, limits, one crossing and one return, the staff code), the jobs (quiet outside the hours and with no limit typed, one notice per crossing, one on the return, a number
 * that cannot be read judges nothing), the pulls guard waiting for its door, and the owner-only door of the settings.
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

import { DEFAULT_GUARDS, edges, guardSettingsOf, guardStateOf, inWorkingHours, overOf, silentStaff, staffCode } from "@/core/guards";
import { guardMessages, guardPulls } from "@/jobs/guards";
import { GET, PUT } from "@/app/api/guards/route";

// Amman is UTC+3 in November: 12:00 UTC = 15:00 there, 04:00 UTC = 07:00
const IN = new Date(Date.UTC(2026, 10, 22, 9, 0));
const BEFORE = new Date(Date.UTC(2026, 10, 22, 4, 0));
const DAY = new Date(Date.UTC(2026, 10, 22));
const HOURS = { from: "10:00", until: "18:00" };
const LIMITS = { hours: HOURS, messages: { maxSpendUsd: 100, maxUnanswered: 20, maxFirstReplyMin: 15 }, pulls: { quietMin: 60 } };

describe("pure: settings and hours", () => {
  it("nothing typed = nothing judged; a bad value is «not typed»", () => {
    expect(guardSettingsOf(null)).toEqual(DEFAULT_GUARDS);
    expect(DEFAULT_GUARDS.hours).toBeNull();
    expect(DEFAULT_GUARDS.pulls.quietMin).toBeNull();
    expect(DEFAULT_GUARDS.messages).toEqual({ maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null });
    const s = guardSettingsOf({ hours: { from: "18:00", until: "10:00" }, messages: { maxSpendUsd: -5, maxUnanswered: "x", maxFirstReplyMin: 0 }, pulls: { quietMin: 0 } });
    expect(s.hours).toBeNull();
    expect(s.messages).toEqual({ maxSpendUsd: null, maxUnanswered: null, maxFirstReplyMin: null });
    expect(s.pulls.quietMin).toBeNull();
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

describe("pure: crossing, return, and who is silent", () => {
  it("a number over its limit; one that cannot be read or has no limit is judged by nothing", () => {
    expect(overOf([{ key: "spend", value: 101, limit: 100 }, { key: "unanswered", value: null, limit: 5 }, { key: "first_reply", value: 99, limit: null }])).toEqual(["spend"]);
    expect(overOf([{ key: "spend", value: 100, limit: 100 }])).toEqual([]);
  });
  it("one crossing, one return, nothing while it stays", () => {
    expect(edges([], ["spend"])).toEqual({ crossed: ["spend"], back: [] });
    expect(edges(["spend"], ["spend"])).toEqual({ crossed: [], back: [] });
    expect(edges(["spend"], [])).toEqual({ crossed: [], back: ["spend"] });
  });
  it("a staff member is silent only when the door said BOTH when she last pulled and that orders wait", () => {
    const t = (min: number) => new Date(IN.getTime() - min * 60_000);
    expect(silentStaff([{ code: 2, lastPullAt: t(61), waiting: 3 }, { code: 1, lastPullAt: t(59), waiting: 3 }, { code: 3, lastPullAt: t(90), waiting: 0 }, { code: 4, lastPullAt: null, waiting: 5 }, { code: 5, lastPullAt: t(120), waiting: null }], 60, IN)).toEqual([2]);
  });
  it("she is named by a code, never a name", () => {
    expect(staffCode(2)).toBe("موظفة ٢");
    expect(staffCode(12)).toBe("موظفة ١٢");
  });
  it("the saved state keeps only what it knows", () => {
    expect(guardStateOf({ messages: ["spend", "junk"], pulls: [3, 3, "x", -1] })).toEqual({ messages: ["spend"], pulls: [3] });
    expect(guardStateOf(null)).toEqual({ messages: [], pulls: [] });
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

describe("the pulls guard", () => {
  beforeEach(async () => {
    await reset();
    h.settings["guards.settings"] = LIMITS;
  });
  it("with no door of the order system it says so and does nothing else (S4)", async () => {
    const r = await guardPulls(IN);
    expect(r).toMatchObject({ skipped: expect.stringContaining("1-هـ") });
    expect(h.notices).toEqual([]);
  });
  it("no minutes typed = nobody is judged", async () => {
    h.settings["guards.settings"] = { ...LIMITS, pulls: { quietMin: null } };
    expect(await guardPulls(IN, async () => [{ code: 1, lastPullAt: new Date(IN.getTime() - 999 * 60_000), waiting: 9 }])).toMatchObject({ skipped: expect.stringContaining("دقايق") });
    expect(h.notices).toEqual([]);
  });
  it("quiet outside the hours and with no hours typed", async () => {
    expect(await guardPulls(BEFORE, async () => [])).toMatchObject({ skipped: expect.stringContaining("برّا") });
    h.settings["guards.settings"] = DEFAULT_GUARDS;
    expect(await guardPulls(IN, async () => [])).toMatchObject({ skipped: expect.stringContaining("ساعات الدوام") });
  });
  it("a staff member silent for an hour: one message to the supervisor and one line in the topic, by CODE; then nothing; then once when she is back", async () => {
    const old = new Date(IN.getTime() - 70 * 60_000);
    const read = async () => [{ code: 2, lastPullAt: old, waiting: 4 }];
    await guardPulls(IN, read);
    expect(h.notices).toHaveLength(2);
    const sup = h.notices.find((n) => n.audience === "supervisor")!;
    const line = h.notices.find((n) => n.audience === "owner")!;
    expect(sup.title).toBe("موظفة ٢ ما سحبت من 60 دقيقة");
    expect(line).toMatchObject({ topic: "girls_requests" });
    expect(JSON.stringify(h.notices)).not.toMatch(/name|اسم/);
    await guardPulls(new Date(IN.getTime() + 60_000), read);
    expect(h.notices).toHaveLength(2);
    await guardPulls(new Date(IN.getTime() + 2 * 60_000), async () => [{ code: 2, lastPullAt: IN, waiting: 4 }]);
    expect(h.notices).toHaveLength(3);
    expect(h.notices[2]!.title).toBe("موظفة ٢ رجعت تسحب");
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
    expect((await put({ hours: HOURS, messages: { maxSpendUsd: null, maxUnanswered: 20, maxFirstReplyMin: null }, pulls: { quietMin: 45 } })).status).toBe(200);
    expect(h.settings["guards.settings"]).toEqual({ hours: HOURS, messages: { maxSpendUsd: null, maxUnanswered: 20, maxFirstReplyMin: null }, pulls: { quietMin: 45 } });
    expect(await (await GET()).json()).toMatchObject({ pulls: { quietMin: 45 } });
    expect((await put({ ...LIMITS, hours: { from: "18:00", until: "10:00" } })).status).toBe(400);
    expect((await put({ ...LIMITS, messages: { ...LIMITS.messages, maxSpendUsd: 0 } })).status).toBe(400);
    expect((await put({ ...LIMITS, extra: 1 })).status).toBe(400);
    expect((await put({ hours: null, messages: LIMITS.messages, pulls: { quietMin: null } })).status).toBe(200);
    expect(h.settings["guards.settings"]).toMatchObject({ pulls: { quietMin: null } });
  });
});
