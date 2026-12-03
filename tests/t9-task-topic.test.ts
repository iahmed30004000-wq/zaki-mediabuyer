/**
 * T9 · D168 — the topic is the TASK's choice: «نتيجتها بتروح لتوبيك» is checked against the register and kept by its key; the task's «نبّهني» piece names that topic on its notice; a «انشر بـ«المشاكل» على تيليجرام» piece sends
 * to a topic of the register (and stops with «ناقص» when it is not set, never to another group); the old object-chat road is untouched. Pretend Telegram; every number made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, sent: [] as { chatId: string; threadId?: number; text: string }[], notices: [] as Record<string, unknown>[] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/notify", () => ({
  createNotification: async (i: Record<string, unknown>) => {
    h.notices.push(i);
    return { created: true, id: "n" };
  },
}));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/telegram", async (orig) => ({
  ...(await orig<typeof import("@/adapters/telegram")>()),
  sendTelegram: async (o: { chatId: string; threadId?: number }, text: string) => {
    h.sent.push({ chatId: o.chatId, ...(o.threadId !== undefined ? { threadId: o.threadId } : {}), text });
  },
}));

import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";
import { RunRefused, updateWorkflow } from "@/server/workflows";

const saved = { ...process.env };
const NOW = new Date("2026-11-30T10:00:00Z");
const owner = { type: "user" as const, id: "u1" };
const wf = (key: string) => (h.db.workflow as unknown as { rows: Record<string, any>[] }).rows.find((r) => r.key === key)!;
const ctx = (slots: Record<string, string>, bag: object = { text: "مرحبا\nشكراً" }, id = "m") => ({ workflow: "job", workflowId: "w1", workflowName: "جولة الليل", runRef: "r1", node: { id, type: "step", label: "x", slots } as never, prev: null, bag, now: NOW });
const book = (over: Record<string, unknown> = {}) => ({ since: "2026-11-01T00:00:00.000Z", chats: { management: "-900001", research: "-900002" }, threads: { problems: 14, china_hunt: 6 }, groups: [], topics: [], ...over });

beforeEach(async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  h.sent.length = 0;
  h.notices.length = 0;
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.setting.create({ data: { key: "telegram.topics", value: book(), version: 1 } });
  await h.db.workflow.create({ data: { ...jobRow("daily", ["read"], { assigneeKey: "claude" }), id: "w1" } });
});
afterEach(() => {
  process.env = { ...saved };
});

describe("the task's result topic", () => {
  it("a topic of the register is kept by its key, whether the owner picked it by key or by the name it carries", async () => {
    await updateWorkflow("daily", { resultTopic: "صيد الصين" }, owner);
    expect(wf("daily").resultTopic).toBe("china_hunt");
    await updateWorkflow("daily", { resultTopic: "problems" }, owner);
    expect(wf("daily").resultTopic).toBe("problems");
  });

  it("a topic that is not in the register is refused, and nothing is written; null takes it off", async () => {
    await updateWorkflow("daily", { resultTopic: "problems" }, owner);
    await expect(updateWorkflow("daily", { resultTopic: "اسم مش معروف" }, owner)).rejects.toBeInstanceOf(RunRefused);
    expect(wf("daily").resultTopic).toBe("problems");
    await updateWorkflow("daily", { resultTopic: null }, owner);
    expect(wf("daily").resultTopic).toBeNull();
  });

  it("the owner's own topic (added by hand) can be chosen too", async () => {
    await h.db.setting.updateMany({ where: { key: "telegram.topics" }, data: { value: book({ groups: [{ key: "g1", name: "جروب فلان" }], topics: [{ key: "t1", name: "طلبات فلان", group: "g1" }] }) } });
    await updateWorkflow("daily", { resultTopic: "طلبات فلان" }, owner);
    expect(wf("daily").resultTopic).toBe("t1");
  });
});

describe("the task's own notice names the task's topic", () => {
  it("«نبّهني» writes its notice for the topic the task chose; with none chosen it names nothing (the feed says «ناقص»)", async () => {
    await updateWorkflow("daily", { resultTopic: "problems" }, owner);
    await ADAPTERS.notify!.run(ctx({ how: "برنّة" }) as never);
    expect(h.notices[0]).toMatchObject({ topic: "problems", source: "workflow" });
    await updateWorkflow("daily", { resultTopic: null }, owner);
    await ADAPTERS.notify!.run(ctx({ how: "برنّة" }, undefined, "m2") as never);
    expect(h.notices[1]).not.toHaveProperty("topic");
  });
});

describe("«انشر بـ«…» على تيليجرام» with a topic of the register", () => {
  it("goes to the topic's group and number, and needs only the bot's key (no owner chat)", async () => {
    delete process.env.TELEGRAM_OWNER_CHAT_ID;
    expect(adapterSupports("post", { sys: "telegram", what: "المشاكل" })).toBe(true);
    expect(adapterMissing("post", { sys: "telegram", what: "المشاكل" })).toBeNull();
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "المشاكل" }) as never)).toMatchObject({ ok: true, note: "نشرنا بتوبيك «المشاكل» على تيليجرام" });
    expect(h.sent).toEqual([{ chatId: "-900001", threadId: 14, text: "مرحبا\nشكراً" }]);
  });

  it("once per run: a second try of the same piece sends nothing", async () => {
    const first = await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "صيد الصين" }) as never);
    const bag = (first as { bag: { sent: string[] } }).bag;
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "صيد الصين" }, bag) as never)).toMatchObject({ ok: true, note: "الرسالة انبعتت قبل" });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]).toMatchObject({ chatId: "-900002", threadId: 6 });
  });

  it("a topic that is not set stops with «ناقص» and sends nothing, to no other group; the bell says it once", async () => {
    const r = await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "رادار" }) as never);
    expect(r).toMatchObject({ ok: false, error: "ناقص: توبيك «رادار» — ضيفه من الإعدادات ← تيليجرام" });
    expect(h.sent).toHaveLength(0);
    expect(h.notices.some((n) => n.title === "ناقص: توبيك «رادار» — ضيفه من الإعدادات ← تيليجرام")).toBe(true);
  });

  it("customer data in the text: nothing is sent", async () => {
    const r = await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "المشاكل" }, { text: "اتصل 0791234567" }) as never);
    expect(r).toMatchObject({ ok: false });
    expect(h.sent).toHaveLength(0);
  });
});
