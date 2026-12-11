/**
 * D237 · «بوت Claude»: Claude reads and sends Telegram through its own MCP door. The hard rules: a topic that is not switched on is never read (nor its messages kept), phones are masked before anything leaves, and a mention goes on its own last line.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb>, audits: [] as unknown[][] }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async (...a: unknown[]) => void h.audits.push(a) }));
vi.mock("@/server/auth", () => ({
  HttpError: class HttpError extends Error {
    constructor(public status: number, message: string) {
      super(message);
    }
  },
}));

import { parseScopes, protectedResourceMetadata, wwwAuthenticate } from "@/core/oauth";
import { POST as telegramDoor } from "@/app/mcp/telegram/route";
import { hashToken } from "@/server/api-token";
import { POST as webhook } from "@/app/api/telegram/webhook/claude/route";
import { readUpdate, visibleText, withMention, findTopic, topicId } from "@/core/tg-claude";
import { maskPrivate, privacyHits } from "@/gateway/privacy";
import { setApproved, clearBot, hookSecretOk, ingest, linkBot, saveToken, setRead, testBot, toolRead, toolSend, toolTopics } from "@/server/claude-bot";
import { TG_TOOLS } from "@/server/mcp/tg-tools";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const TOKEN = "123456789:AAH_fakeFakeFakeFakeFakeFakeFakeFake12";
const calls: { url: string; body: Record<string, any> | null }[] = [];

const msg = (over: Record<string, unknown> = {}) => ({
  update_id: 1,
  message: { message_id: 10, message_thread_id: 7, is_topic_message: true, date: 1_796_000_000, chat: { id: -1001, type: "supergroup", title: "الادارة", is_forum: true }, from: { first_name: "أحمد", last_name: "ك", is_bot: false }, text: "مرحبا", ...over },
});

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  h.audits.length = 0;
  calls.length = 0;
  process.env.SECRETS_MASTER_KEY = "0123456789abcdef".repeat(4);
  process.env.APP_URL = "https://mb.example.test";
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    if (url.endsWith("/getMe")) return new Response(JSON.stringify({ ok: true, result: { username: "claude_zaki_bot", first_name: "Claude Bot" } }));
    return new Response(JSON.stringify({ ok: true, result: {} }));
  });
});

describe("what leaves the server is masked", () => {
  it("phones (any shape), e-mails and keys are replaced; dates stay; nothing the privacy net knows is left", () => {
    const dirty = "كلّمه على 0944 123 456 أو +963 944-123-456 أو ٠٩٤٤١٢٣٤٥٦ أو 962791234567، وإيميله a.b@mail.com، ومفتاحه EAAB1234567890ABCDEFGHIJ، بتاريخ 2026-12-11";
    const clean = maskPrivate(dirty);
    expect(clean).not.toMatch(/944|791|mail\.com|EAAB/);
    expect(clean).toContain("2026-12-11");
    expect(privacyHits(clean)).toEqual([]);
    expect(clean).toContain("[رقم هاتف]");
  });
  it("a voice message has no text; a picture shows its caption after its kind", () => {
    expect(visibleText("voice", null)).toBe("[رسالة صوتية]");
    expect(visibleText("photo", "الطلب 0944123456")).toBe("[صورة] الطلب [رقم هاتف]");
    expect(visibleText("text", "hi")).toBe("hi");
  });
});

describe("the mention is on its own last line", () => {
  it("added at the end, not doubled, and only a username", () => {
    expect(withMention("خلص الشغل", "@abdullah_zaki")).toEqual({ ok: true, text: "خلص الشغل\n@abdullah_zaki" });
    expect(withMention("خلص الشغل\n@abdullah_zaki", "abdullah_zaki")).toEqual({ ok: true, text: "خلص الشغل\n@abdullah_zaki" });
    expect(withMention("سلام @abdullah_zaki كيفك", "@abdullah_zaki")).toEqual({ ok: true, text: "سلام @abdullah_zaki كيفك\n@abdullah_zaki" });
    expect(withMention("x", "عبدالله").ok).toBe(false);
    expect(withMention("x  \n", undefined)).toEqual({ ok: true, text: "x" });
  });
});

describe("reading an update", () => {
  it("a topic message, a reply to the topic's own opening, a voice message, a topic's name, the bot joining; a private chat is nothing", () => {
    const a = readUpdate(msg())!;
    expect(a.chat).toEqual({ id: "-1001", title: "الادارة", kind: "supergroup", isForum: true });
    expect(a.message).toMatchObject({ threadId: 7, messageId: 10, fromName: "أحمد ك", kind: "text", text: "مرحبا", replyTo: null });
    expect(readUpdate(msg({ reply_to_message: { message_id: 7 } }))!.message!.replyTo).toBeNull();
    expect(readUpdate(msg({ reply_to_message: { message_id: 9 } }))!.message!.replyTo).toBe(9);
    expect(readUpdate(msg({ text: undefined, voice: { duration: 3 } }))!.message!.kind).toBe("voice");
    expect(readUpdate(msg({ text: undefined, forum_topic_created: { name: "المشاكل" }, message_thread_id: undefined, message_id: 55 }))!.topicName).toEqual({ threadId: 55, name: "المشاكل" });
    expect(readUpdate({ my_chat_member: { chat: { id: -1001, type: "supergroup", title: "G" }, new_chat_member: { status: "administrator" } } })!.botStatus).toBe("administrator");
    expect(readUpdate({ message: { message_id: 1, date: 1, chat: { id: 5, type: "private" }, text: "x" } })).toBeNull();
  });
});

describe("the bot's key and its link", () => {
  it("the key is sealed and never comes back; «جرّب» reads the bot's name; «اربط» sets the webhook with its own secret", async () => {
    await expect(saveToken("not a key", "u1")).rejects.toThrow();
    await saveToken(TOKEN, "u1");
    const r = rows("telegramBot")[0]!;
    expect(r.tokenEnc).toMatch(/^s1:/);
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(r.tokenLast4).toBe(TOKEN.slice(-4));
    expect(JSON.stringify(h.audits)).not.toContain(TOKEN);
    expect(await testBot()).toEqual({ ok: true, username: "claude_zaki_bot", name: "Claude Bot" });
    expect(await linkBot("u1")).toEqual({ ok: true });
    const hook = calls.find((c) => c.url.endsWith("/setWebhook"))!;
    expect(hook.body!.url).toBe("https://mb.example.test/api/telegram/webhook/claude");
    expect(hook.body!.allowed_updates).toEqual(["message", "my_chat_member"]);
    expect(await hookSecretOk(hook.body!.secret_token)).toBe(true);
    expect(await hookSecretOk("nope")).toBe(false);
    expect(await hookSecretOk("")).toBe(false);
  });
});

async function ready() {
  await saveToken(TOKEN, "u1");
  await linkBot("u1");
}

describe("a bot key typed in a chat", () => {
  it("loses both halves, not only the digits", () => {
    const t = maskPrivate("المفتاح 123456789:AAHfeHEgCSfGdF-pUuKkX7ZpLqRrTtWwYy9 خلص"); // scan-secrets:ignore
    expect(t).not.toContain("AAHfe");
    expect(t).not.toContain("123456789");
  });
});

describe("a group the owner did not approve (anybody can add the bot to a group)", () => {
  it("is not listed to Claude, cannot be read or sent to, and cannot have its topic switched on", async () => {
    await ready();
    await ingest(msg());
    expect(rows("telegramChat")[0]).toMatchObject({ chatId: "-1001", approved: false });
    expect(((await toolTopics()) as unknown as { data: { topics: unknown[] } }).data.topics).toHaveLength(0);
    expect((await toolRead({ topic: "-1001:7" })).ok).toBe(false);
    expect((await toolSend({ topic: "-1001:7", text: "مرحبا" }, "a")).ok).toBe(false);
    expect(calls.filter((c) => c.url.endsWith("/sendMessage"))).toHaveLength(0);
    await expect(setRead("-1001", 7, true, "u1")).rejects.toThrow();
  });
  it("taking the approval back switches its topics off and forgets what was kept", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    await setRead("-1001", 7, true, "u1");
    await ingest(msg({ message_id: 11 }));
    expect(rows("telegramMessage")).toHaveLength(1);
    await setApproved("-1001", false, "u1");
    expect(rows("telegramMessage")).toHaveLength(0);
    expect(rows("telegramTopic")[0]).toMatchObject({ readOn: false });
    await ingest(msg({ message_id: 12 }));
    expect(rows("telegramMessage")).toHaveLength(0);
  });
  it("a new key is a new bot: the old groups, switches and messages do not carry over", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    await saveToken("987654321:BBHfeHEgCSfGdF-pUuKkX7ZpLqRrTtWwYy9", "u1"); // scan-secrets:ignore
    expect(rows("telegramChat")).toHaveLength(0);
    expect(rows("telegramTopic")).toHaveLength(0);
  });
});

describe("privacy: a topic that is not switched on is never read", () => {
  it("the topic is known but its messages are not even kept, and tg_read answers why", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    expect(rows("telegramTopic")).toHaveLength(1);
    expect(rows("telegramTopic")[0]).toMatchObject({ chatId: "-1001", threadId: 7, readOn: false });
    expect(rows("telegramMessage")).toHaveLength(0);
    const r = await toolRead({ topic: "-1001:7" });
    expect(r.ok).toBe(false);
    expect(r.text).toContain("مش مفعّل للقراءة");
    expect(JSON.stringify(r)).not.toContain("مرحبا");
  });
  it("after the owner switches it on, messages are kept (masked) and read back; off again forgets them", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    await setRead("-1001", 7, true, "u1");
    await ingest(msg({ message_id: 11, text: "كلّم الزبون 0944123456", date: 1_796_000_100 }));
    await ingest(msg({ message_id: 12, text: undefined, voice: { duration: 2 }, date: 1_796_000_200 }));
    expect(JSON.stringify(rows("telegramMessage"))).not.toContain("0944123456");
    const r = await toolRead({ topic: "-1001:7", limit: 10 });
    expect(r.ok).toBe(true);
    const list = (r as unknown as { data: { messages: { id: number; text: string; from: string }[] } }).data.messages;
    expect(list.map((m) => m.id)).toEqual([11, 12]);
    expect(list[0]!.text).toBe("كلّم الزبون [رقم هاتف]");
    expect(list[1]!.text).toBe("[رسالة صوتية]");
    expect(list[0]!.from).toBe("أحمد ك");
    await setRead("-1001", 7, false, "u1");
    expect(rows("telegramMessage")).toHaveLength(0);
    expect((await toolRead({ topic: "-1001:7" })).ok).toBe(false);
    expect(h.audits.some((a) => a[1] === "telegram.read_switch")).toBe(true);
  });
  it("tg_topics lists the topics with their switch, all OFF by default", async () => {
    await ready();
    await ingest(msg());
    await ingest(msg({ message_thread_id: undefined, message_id: 3 }));
    await setApproved("-1001", true, "u1");
    const r = await toolTopics();
    expect(r.ok).toBe(true);
    const topics = (r as unknown as { data: { topics: { id: string; read: boolean }[] } }).data.topics;
    expect(topics.map((t) => t.id).sort()).toEqual(["-1001:0", "-1001:7"]);
    expect(topics.every((t) => t.read === false)).toBe(true);
  });
  it("before the bot is linked, every tool says what is missing and gives nothing", async () => {
    expect((await toolTopics()).ok).toBe(false);
    await saveToken(TOKEN, "u1");
    expect((await toolRead({ topic: "x" })).text).toContain("اربط");
  });
  it("removing the bot removes the key and what was kept", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    await setRead("-1001", 7, true, "u1");
    await ingest(msg({ message_id: 11 }));
    await clearBot("u1");
    expect(rows("telegramChat")).toHaveLength(0);
    expect(rows("telegramTopic")).toHaveLength(0);
    expect(rows("telegramBot")).toHaveLength(0);
    expect(rows("telegramMessage")).toHaveLength(0);
  });
});

describe("sending", () => {
  it("goes through the Claude bot to the topic; the mention is its own last line; a reply carries reply_parameters", async () => {
    await ready();
    await ingest(msg());
    await setApproved("-1001", true, "u1");
    const r = await toolSend({ topic: "-1001:7", text: "خلصت", mention: "@abdullah_zaki", reply_to: 10 }, "mcp:Claude");
    expect(r.ok).toBe(true);
    const sent = calls.find((c) => c.url.endsWith("/sendMessage"))!;
    expect(sent.url).toContain(`/bot${TOKEN}/`);
    expect(sent.body).toMatchObject({ chat_id: "-1001", message_thread_id: 7, text: "خلصت\n@abdullah_zaki", reply_parameters: { message_id: 10 } });
    expect(h.audits.some((a) => a[1] === "telegram.claude_send")).toBe(true);
    expect(JSON.stringify(h.audits)).not.toContain("خلصت");
  });
  it("the general topic has no thread id; a text with a phone or a bad mention is refused and nothing is sent", async () => {
    await ready();
    await ingest(msg({ message_thread_id: undefined }));
    await setApproved("-1001", true, "u1");
    expect((await toolSend({ topic: "-1001:0", text: "تمام" }, "a")).ok).toBe(true);
    expect(calls.find((c) => c.url.endsWith("/sendMessage"))!.body).not.toHaveProperty("message_thread_id");
    calls.length = 0;
    expect((await toolSend({ topic: "-1001:0", text: "اتصل 0944123456" }, "a")).ok).toBe(false);
    expect((await toolSend({ topic: "-1001:0", text: "x", mention: "عبدالله" }, "a")).ok).toBe(false);
    expect((await toolSend({ topic: "nobody", text: "x" }, "a")).ok).toBe(false);
    expect(calls.filter((c) => c.url.endsWith("/sendMessage"))).toHaveLength(0);
  });
});

describe("the tools", () => {
  it("are three, each in the telegram scope, and findTopic never guesses between two of the same name", () => {
    expect(TG_TOOLS.map((t) => t.name)).toEqual(["tg_topics", "tg_read", "tg_send"]);
    const a = { chatId: "-1", threadId: 1, name: "المشاكل", group: "أ", approved: true, readOn: false };
    const b = { chatId: "-2", threadId: 1, name: "المشاكل", group: "ب", approved: true, readOn: false };
    expect(findTopic([a, b], "المشاكل").ok).toBe(false);
    expect(findTopic([a, b], topicId("-2", 1))).toEqual({ ok: true, topic: b });
    expect(findTopic([a], "  المشاكل ")).toEqual({ ok: true, topic: a });
  });
});

describe("the Telegram connector's sign-in", () => {
  it("asking for nothing on /mcp/telegram gets the Telegram scope only; on /mcp it is still everything", () => {
    expect(parseScopes("", "https://mb.example.test/mcp/telegram")).toEqual(["mcp:telegram"]);
    expect(parseScopes("", "https://mb.example.test/mcp/telegram/")).toEqual(["mcp:telegram"]);
    expect(parseScopes("", "https://mb.example.test/mcp").length).toBeGreaterThan(1);
    expect(parseScopes("mcp:read mcp:push", "https://mb.example.test/mcp/telegram")).toEqual(["mcp:telegram"]);
    expect(protectedResourceMetadata("https://mb.example.test", "/mcp/telegram").scopes_supported).toEqual(["mcp:telegram"]);
  });
});

describe("the doors and the webhook", () => {
  it("the webhook answers 401 without Telegram's secret (and does not store), 200 with it", async () => {
    await ready();
    const hook = calls.find((c) => c.url.endsWith("/setWebhook"))!;
    const post = (secret?: string) => webhook(new Request("https://mb.example.test/api/telegram/webhook/claude", { method: "POST", headers: secret ? { "x-telegram-bot-api-secret-token": secret } : {}, body: JSON.stringify(msg()) }));
    expect((await post()).status).toBe(401);
    expect((await post("wrong")).status).toBe(401);
    expect(rows("telegramChat")).toHaveLength(0);
    expect((await post(hook.body!.secret_token as string)).status).toBe(200);
    expect(rows("telegramChat")).toHaveLength(1);
  });
  it("the sign-in discovery names the Telegram door, and a thread id outside a forum is not a topic", () => {
    expect(protectedResourceMetadata("https://mb.example.test", "/mcp/telegram").resource).toBe("https://mb.example.test/mcp/telegram");
    expect(protectedResourceMetadata("https://mb.example.test").resource).toBe("https://mb.example.test/mcp");
    expect(wwwAuthenticate("https://mb.example.test", "/mcp/telegram")).toContain("/mcp/telegram");
    const plain = readUpdate({ update_id: 1, message: { message_id: 5, message_thread_id: 99, date: 1_796_000_000, chat: { id: -2, type: "supergroup", title: "عادي" }, text: "رد" } });
    expect(plain?.message?.threadId).toBe(0);
  });
});

describe("the /mcp/telegram door, end to end", () => {
  const send = (token: string | null, method: string, params?: unknown) =>
    telegramDoor(new Request("https://mb.example.test/mcp/telegram", { method: "POST", headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
  const make = async (plain: string, scopes: string[]) => h.db.apiToken.create({ data: { name: plain, scopes, tokenHash: hashToken(plain), prefix: plain.slice(0, 8) } });
  it("no token → 401 that points at the Telegram door; the list holds only the three tools; a token of another scope cannot send or push", async () => {
    const none = await send(null, "tools/list");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate") ?? "").toContain("/mcp/telegram");
    await make("mbm_tg-only-token-000", ["mcp:telegram"]);
    await make("mbm_read-only-token-000", ["mcp:read"]);
    const list = (await (await send("mbm_tg-only-token-000", "tools/list")).json()) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name).sort()).toEqual(["tg_read", "tg_send", "tg_topics"]);
    const push = (await (await send("mbm_tg-only-token-000", "tools/call", { name: "push_metrics", arguments: {} })).json()) as { error?: unknown; result?: { isError?: boolean } };
    expect(push.error ?? push.result?.isError).toBeTruthy();
    const readerList = (await (await send("mbm_read-only-token-000", "tools/list")).json()) as { result: { tools: { name: string }[] } };
    expect(readerList.result.tools).toHaveLength(0);
    const blocked = (await (await send("mbm_read-only-token-000", "tools/call", { name: "tg_send", arguments: { topic: "-1:0", text: "x" } })).json()) as { error?: unknown; result?: { isError?: boolean } };
    expect(blocked.error ?? blocked.result?.isError).toBeTruthy();
    expect(calls.filter((c) => c.url.endsWith("/sendMessage"))).toHaveLength(0);
  });
});
