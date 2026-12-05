/**
 * T9 · why a Telegram message did not go. Telegram's own sentence (`description`) is read into a cause the owner understands, kept on the delivery row and shown beside the topic — instead of «ما وصلت» alone.
 * A topic whose numbers were missing when a message came is retried the minute they are saved (it used to stay «missing» for good). Every number, key and name here is made up; nothing leaves the process.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { sendTelegram, TelegramError } from "@/adapters/telegram";
import { explainTelegram, scrubDescription, telegramCause } from "@/core/telegram-errors";
import { TOPIC_CATALOG, TOPIC_GROUPS, emptyBook, type TopicBook } from "@/core/telegram-topics";
import { feedTopics } from "@/jobs/topic-feed";
import { createNotification } from "@/server/notify";
import { lastDeliveries, sendToTopic } from "@/server/topics";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const NOW = new Date("2026-11-22T10:00:00.000Z");
const KEY = "123456789:AAFakeKeyFakeKeyFakeKeyFakeKeyFake0";

function filled(): TopicBook {
  const b = emptyBook();
  b.since = "2026-11-20T00:00:00.000Z";
  TOPIC_GROUPS.forEach((g, i) => (b.chats[g.key] = `-90000${i + 1}`));
  TOPIC_CATALOG.forEach((t, i) => (b.threads[t.key] = 100 + i));
  return b;
}
const tgAnswering = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("Telegram's sentence is read into a cause and what to do", () => {
  it.each([
    ["Bad Request: chat not found", 400, "رقم الجروب غلط"],
    ["Bad Request: message thread not found", 400, "رقم التوبيك غلط"],
    ["Forbidden: bot was kicked from the supergroup chat", 403, "انطرد"],
    ["Bad Request: not enough rights to send text messages to the chat", 400, "ما عنده صلاحية"],
    ["Bad Request: TOPIC_CLOSED", 400, "مسكّر"],
    ["Unauthorized", 401, "مفتاح البوت غلط"],
  ])("«%s» (%i)", (description, status, words) => {
    expect(telegramCause({ status, description }).cause).toContain(words);
    expect(explainTelegram({ status, description })).toContain(description);
  });
  it("a 429 says how long to wait; a call that never reached Telegram says it is the network", () => {
    expect(explainTelegram({ status: 429, description: "Too Many Requests: retry after 7", retryAfter: 7 })).toContain("7 ثانية");
    expect(explainTelegram({ status: 0, description: "ENOTFOUND" })).toContain("الشبكة");
    expect(explainTelegram({ status: 0, description: "ENOTFOUND" })).toContain("ENOTFOUND");
  });
  it("an answer with no sentence still says the status; the key is cut out of anything kept", () => {
    expect(explainTelegram({ status: 418 })).toBe("تيليجرام ردّ 418");
    expect(scrubDescription(`bad ${KEY} request`, [KEY])).not.toContain("AAFake");
    expect(scrubDescription(`bad ${KEY} request`)).not.toContain("AAFake");
  });
});

describe("the adapter keeps Telegram's words, never the key", () => {
  it("a refused call throws with the status, the description and the wait", async () => {
    const f = tgAnswering(400, { ok: false, error_code: 400, description: "Bad Request: message thread not found" });
    await expect(sendTelegram({ token: KEY, chatId: "-1", threadId: 5, fetch: f }, "x")).rejects.toMatchObject({ status: 400, description: "Bad Request: message thread not found", message: "Telegram answered 400" });
    const g = tgAnswering(429, { description: "Too Many Requests: retry after 9", parameters: { retry_after: 9 } });
    await expect(sendTelegram({ token: KEY, chatId: "-1", fetch: g }, "x")).rejects.toMatchObject({ status: 429, retryAfter: 9 });
  });
  it("a description that echoes the key is scrubbed; a network failure is a status-0 error with the name of the failure only", async () => {
    const f = tgAnswering(400, { description: `Bad Request: ${KEY} is wrong` });
    const e = (await sendTelegram({ token: KEY, chatId: "-1", fetch: f }, "x").catch((x) => x)) as TelegramError;
    expect(JSON.stringify([e.message, e.description])).not.toContain("AAFake");
    const down = (async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND", message: `getaddrinfo ENOTFOUND api.telegram.org/bot${KEY}` } });
    }) as unknown as typeof fetch;
    const n = (await sendTelegram({ token: KEY, chatId: "-1", fetch: down }, "x").catch((x) => x)) as TelegramError;
    expect(n).toMatchObject({ status: 0, description: "ENOTFOUND" });
    expect(JSON.stringify([n.message, n.description])).not.toContain("AAFake");
  });
});

describe("the reason is on the delivery row and beside the topic", () => {
  it("a message the topic refused keeps Telegram's words, and «آخر رسالة» carries them", async () => {
    const n = await createNotification({ urgency: "orange", audience: "owner", kind: "run.stuck", title: "مهمة واقفة", body: "x", href: "/tasks/a", key: "k1" } as never);
    const f = tgAnswering(400, { ok: false, description: "Bad Request: message thread not found" });
    await feedTopics(NOW, { book: filled(), token: KEY, fetch: f, origin: "https://mb.example.test" });
    const row = rows("topicDelivery").find((r) => r.ref === `n:${n.id}`)!;
    expect(row).toMatchObject({ status: "failed" });
    expect(row.lastError).toContain("رقم التوبيك غلط");
    expect(row.lastError).toContain("message thread not found");
    expect(row.lastError).not.toContain("AAFake");
    const last = await lastDeliveries();
    expect(last[row.topic]).toMatchObject({ status: "failed" });
    expect(last[row.topic]!.error).toContain("رقم التوبيك غلط");
  });
  it("sendToTopic answers with the cause too (a report sender says it on its run)", async () => {
    const r = await sendToTopic("problems", "نص", { book: filled(), token: KEY, fetch: tgAnswering(403, { description: "Forbidden: bot was kicked from the supergroup chat" }) });
    expect(r).toMatchObject({ ok: false, retryable: true });
    expect(!r.ok && r.error).toContain("انطرد");
  });
});

describe("a topic that had no numbers waits for them, and goes when they are saved", () => {
  it("«missing» is not final: the same notice goes out once the thread number is written", async () => {
    const book = filled();
    delete book.threads.problems;
    const n = await createNotification({ urgency: "orange", audience: "owner", kind: "run.failed", title: "جولة فشلت", body: "x", href: "/tasks/a", key: "k2" } as never);
    const sent: unknown[] = [];
    const f = (async (_u: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await feedTopics(NOW, { book, token: KEY, fetch: f, origin: "https://mb.example.test" });
    expect(sent).toHaveLength(0);
    expect(rows("topicDelivery").find((r) => r.ref === `n:${n.id}`)).toMatchObject({ status: "missing" });
    // still not set: still nothing, still «missing» (no duplicate row)
    await feedTopics(new Date(NOW.getTime() + 60_000), { book, token: KEY, fetch: f, origin: "https://mb.example.test" });
    expect(sent).toHaveLength(0);
    expect(rows("topicDelivery").filter((r) => r.ref === `n:${n.id}`)).toHaveLength(1);
    // the number is written
    book.threads.problems = 777;
    await feedTopics(new Date(NOW.getTime() + 120_000), { book, token: KEY, fetch: f, origin: "https://mb.example.test" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ message_thread_id: 777 });
    expect(rows("topicDelivery").find((r) => r.ref === `n:${n.id}`)).toMatchObject({ status: "sent" });
    // and it is told once only
    await feedTopics(new Date(NOW.getTime() + 180_000), { book, token: KEY, fetch: f, origin: "https://mb.example.test" });
    expect(sent).toHaveLength(1);
  });
});
