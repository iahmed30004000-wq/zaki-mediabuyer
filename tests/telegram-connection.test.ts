import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
const reg = vi.hoisted(() => ({ book: { since: null as string | null, chats: {} as Record<string, string>, threads: {}, groups: [], topics: [] } }));
vi.mock("@/server/topics", () => ({ loadBook: async () => reg.book }));

import { ROWS, checkValue, fieldOf, isSecretField } from "@/core/connections";
import { testRow } from "@/server/connection-tests";

/** A fake Telegram: every call is remembered, the answers come from the table. */
function telegram(answers: Record<string, { status?: number; body?: unknown }>) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    const method = String(url).split("/").pop()!.split("?")[0]!;
    calls.push(method);
    const a = answers[method] ?? { status: 404 };
    return new Response(JSON.stringify(a.body ?? { ok: true, result: {} }), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("Telegram is a connection the owner fills in the site", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AAtesttoken";
    process.env.TELEGRAM_OWNER_CHAT_ID = "555";
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("is an external row with the bot key and the webhook secret sealed, the chat id plain", () => {
    const row = ROWS.find((r) => r.key === "telegram")!;
    expect(row.kind).toBe("external");
    expect(row.testable).toBe(true);
    expect(row.fields.map((f) => f.name)).toEqual(["TELEGRAM_BOT_TOKEN", "TELEGRAM_OWNER_CHAT_ID", "TELEGRAM_WEBHOOK_SECRET", "TELEGRAM_ALLOWED_CHAT_IDS"]);
    expect(isSecretField(fieldOf("TELEGRAM_BOT_TOKEN")!)).toBe(true);
    expect(isSecretField(fieldOf("TELEGRAM_WEBHOOK_SECRET")!)).toBe(true);
    expect(isSecretField(fieldOf("TELEGRAM_OWNER_CHAT_ID")!)).toBe(false);
  });

  it("takes the shapes BotFather and @userinfobot give", () => {
    expect(checkValue(fieldOf("TELEGRAM_BOT_TOKEN")!, "123456789:AAH-x_yzABCDEF1234567890abcdefghij").ok).toBe(true);
    expect(checkValue(fieldOf("TELEGRAM_BOT_TOKEN")!, "123456789: AA").ok).toBe(false);
    expect(checkValue(fieldOf("TELEGRAM_OWNER_CHAT_ID")!, "123456789").ok).toBe(true);
    expect(checkValue(fieldOf("TELEGRAM_OWNER_CHAT_ID")!, "-1001234567890").ok).toBe(true);
    expect(checkValue(fieldOf("TELEGRAM_OWNER_CHAT_ID")!, "abc def").ok).toBe(false);
  });

  it("«اختبر الربط» reads who the bot is and whether it sees the chat — and sends no message", async () => {
    const t = telegram({ getMe: { body: { ok: true, result: { username: "zaki_bot" } } }, getChat: { body: { ok: true, result: { id: 555 } } } });
    const r = await testRow("telegram", "u1", t.f);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("@zaki_bot");
    expect(t.calls).toEqual(["getMe", "getChat"]);
    expect(t.calls).not.toContain("sendMessage");
    expect(r.message).not.toContain("AAtesttoken");
  });

  it("also reads, for each group of the topics register, whether the bot is an administrator there (two reads each, nothing sent)", async () => {
    reg.book = { since: null, chats: { management: "-900001", research: "-900002" }, threads: {}, groups: [], topics: [] };
    const calls: string[] = [];
    const f = (async (url: string) => {
      const u = String(url);
      calls.push(u.split("/").pop()!.split("?")[0]!);
      if (u.includes("getMe")) return new Response(JSON.stringify({ ok: true, result: { id: 77, username: "zaki_bot" } }));
      if (u.includes("getChatMember")) return new Response(JSON.stringify({ ok: true, result: { status: u.includes("-900001") ? "administrator" : "member" } }));
      return new Response(JSON.stringify({ ok: true, result: {} }));
    }) as unknown as typeof fetch;
    const r = await testRow("telegram", "u1", f);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("@zaki_bot");
    expect(r.message).toContain("1 من 2");
    expect(r.message).toContain("ناقص: أبحاث (مش مشرف)");
    expect(calls).not.toContain("sendMessage");
    expect(r.message).not.toContain("AAtesttoken");
    reg.book = { since: null, chats: {}, threads: {}, groups: [], topics: [] };
  });

  it("says plainly what is wrong: no key, no chat, a refused key, a chat the bot cannot see", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect((await testRow("telegram", "u1", telegram({}).f)).message).toContain("@BotFather");
    process.env.TELEGRAM_BOT_TOKEN = "123456789:AAtesttoken";
    delete process.env.TELEGRAM_OWNER_CHAT_ID;
    expect((await testRow("telegram", "u1", telegram({}).f)).message).toContain("@userinfobot");
    process.env.TELEGRAM_OWNER_CHAT_ID = "555";
    const refused = await testRow("telegram", "u1", telegram({ getMe: { status: 401 } }).f);
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain("رفض المفتاح");
    const blind = await testRow("telegram", "u1", telegram({ getMe: { body: { result: { username: "zaki_bot" } } }, getChat: { status: 400 } }).f);
    expect(blind.ok).toBe(false);
    expect(blind.message).toContain("Start");
    expect(blind.message).not.toContain("AAtesttoken");
  });
});
