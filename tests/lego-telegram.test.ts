/**
 * LEGO · L22 — Telegram as pieces the site runs itself («ابعت رسالة» · «انشر»): only to chats the bot may talk to, the words checked against the rules first, never twice for one piece in one run.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowedChats } from "@/adapters/telegram";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, sent: [] as { chatId: string; text: string }[], fail: null as string | null }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb } = await import("./helpers/fake-db");
  h.db = makeFakeDb();
  return { db: h.db };
});
vi.mock("@/server/notify", () => ({ createNotification: async () => ({ created: true, id: "n" }) }));
vi.mock("@/lib/numbers-view", () => ({ loadNumbers: async () => ({ demo: false, totals: { current: {}, prev: {}, avg7: {} }, products: [] }) }));
vi.mock("@/adapters/telegram", async (orig) => ({
  ...(await orig<typeof import("@/adapters/telegram")>()),
  sendTelegram: async (o: { chatId: string }, text: string) => {
    if (h.fail) throw new Error(h.fail);
    h.sent.push({ chatId: o.chatId, text });
  },
}));

import { ADAPTERS, adapterMissing, adapterSupports } from "@/server/piece-adapters";

const saved = { ...process.env };
const NOW = new Date("2026-11-30T10:00:00Z");
const ctx = (slots: Record<string, string>, bag: object = { text: "مرحبا\nشكراً" }, id = "m") => ({ workflow: "job", workflowId: "w1", workflowName: "job", runRef: "r1", node: { id, type: "step", label: "x", slots } as never, prev: null, bag, now: NOW });

beforeEach(async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:abc";
  process.env.TELEGRAM_OWNER_CHAT_ID = "111";
  process.env.TELEGRAM_ALLOWED_CHAT_IDS = "222, 333";
  h.sent.length = 0;
  h.fail = null;
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  await h.db.actor.create({ data: { key: "sami", name: "سامي", kind: "person", active: true } });
  await h.db.systemObject.create({ data: { system: "telegram", capability: "msg", label: "سامي", ref: "222", active: true } });
  await h.db.systemObject.create({ data: { system: "telegram", capability: "msg", label: "ليث", ref: "999", active: true } });
  await h.db.actor.create({ data: { key: "laith", name: "ليث", kind: "person", active: true } });
  await h.db.systemObject.create({ data: { system: "telegram", capability: "post", label: "قناة الفريق", ref: "333", active: true } });
});
afterEach(() => {
  process.env = { ...saved };
});

describe("telegram pieces", () => {
  it("the chats the bot may talk to", () => {
    expect([...allowedChats({ TELEGRAM_OWNER_CHAT_ID: "1", TELEGRAM_ALLOWED_CHAT_IDS: " 2, 3 ,," })]).toEqual(["1", "2", "3"]);
  });
  it("which words the site carries out", () => {
    expect(adapterSupports("msg", { sys: "telegram", actor: "sami" })).toBe(true);
    expect(adapterSupports("msg", { sys: "telegram", actor: "all" })).toBe(false);
    expect(adapterSupports("msg", { sys: "whatsapp", actor: "sami" })).toBe(false);
    expect(adapterSupports("post", { sys: "telegram", what: "قناة الفريق" })).toBe(true);
    expect(adapterSupports("post", { sys: "workspace", what: "x" })).toBe(true);
  });
  it("a message to the owner goes to his own chat; to a person, to the chat linked for him", async () => {
    expect(await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "owner" }) as never)).toMatchObject({ ok: true, note: "بعتنا رسالة لـowner على تيليجرام" });
    expect(await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "sami" }, { text: "مرحبا\nشكراً" }, "m2") as never)).toMatchObject({ ok: true });
    expect(h.sent).toEqual([{ chatId: "111", text: "مرحبا\nشكراً" }, { chatId: "222", text: "مرحبا\nشكراً" }]);
  });
  it("never to a chat the bot is not allowed to talk to, or one nobody linked", async () => {
    expect(await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "laith" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("مش من المسموحات") });
    await h.db.actor.create({ data: { key: "nobody", name: "حدا", kind: "person", active: true } });
    expect(await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "nobody" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما في محادثة") });
    expect(h.sent).toHaveLength(0);
  });
  it("a post goes to the object's chat; with no text, or customer data in it, nothing is sent", async () => {
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "قناة الفريق" }) as never)).toMatchObject({ ok: true });
    expect(h.sent[0]!.chatId).toBe("333");
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "قناة الفريق" }, {}) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما في نص") });
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "قناة الفريق" }, { text: "اتصل 0791234567" }) as never)).toMatchObject({ ok: false, breach: "stop" });
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "غير موجودة" }) as never)).toMatchObject({ ok: false, error: expect.stringContaining("ما إله محادثة") });
    expect(h.sent).toHaveLength(1);
  });
  it("one piece sends once per run, even when it is tried again", async () => {
    const first = await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "owner" }) as never);
    const bag = (first as { bag: { sent: string[] } }).bag;
    expect(bag.sent).toEqual(["m"]);
    expect(await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "owner" }, bag) as never)).toMatchObject({ ok: true, note: "الرسالة انبعتت قبل" });
    expect(h.sent).toHaveLength(1);
  });
  it("Telegram's answer is told by its status only — never the address that carries the token", async () => {
    h.fail = "Telegram answered 429";
    const r = await ADAPTERS.msg!.run(ctx({ sys: "telegram", actor: "owner" }) as never);
    expect(r).toMatchObject({ ok: false, error: "تيليجرام ردّ 429", retryable: true });
    expect(JSON.stringify(r)).not.toContain("123:abc");
  });
  it("without the link: «ناقص مفتاح: مفتاح بوت تيليجرام — حطّه من الربط ← تيليجرام»", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect(adapterMissing("msg", { sys: "telegram", actor: "sami" })).toBe("ناقص مفتاح: مفتاح بوت تيليجرام — حطّه من الربط ← تيليجرام");
    expect(await ADAPTERS.post!.run(ctx({ sys: "telegram", what: "قناة الفريق" }) as never)).toMatchObject({ ok: false, error: "ناقص مفتاح: مفتاح بوت تيليجرام — حطّه من الربط ← تيليجرام" });
  });
});
