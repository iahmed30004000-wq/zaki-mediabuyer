/**
 * T9 · D168 — every kind of message goes to the Telegram topic that carries its name. On the in-memory stand-in for the database, with a pretend Telegram that records every request and never leaves the process.
 * Every chat number and topic number here is made up. What is held: each type to its own group and topic · a decision is a notice and a link, never buttons · a topic that is not set sends nothing, goes nowhere else
 * and says «ناقص» once · once only · nothing older than the day the register was saved · no customer data · a failure is tried again on the ladder · the result of a task goes where the TASK chose.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));

import { MAX_ATTEMPTS } from "@/core/notify-plan";
import { TOPIC_CATALOG, TOPIC_GROUPS, emptyBook, type TopicBook } from "@/core/telegram-topics";
import { feedTopics } from "@/jobs/topic-feed";
import { createNotification } from "@/server/notify";
import { sendReport, sendTaskResult, sendToTopic, TopicRefusal } from "@/server/topics";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const NOW = new Date("2026-11-22T10:00:00.000Z");
const min = (m: number) => new Date(NOW.getTime() + m * 60_000);
const ORIGIN = "https://mb.example.test";

/** every group has a made-up chat, every topic a made-up thread: thread = 100 + its place in the catalog */
function filled(): TopicBook {
  const b = emptyBook();
  b.since = "2026-11-20T00:00:00.000Z";
  TOPIC_GROUPS.forEach((g, i) => (b.chats[g.key] = `-90000${i + 1}`));
  TOPIC_CATALOG.forEach((t, i) => (b.threads[t.key] = 100 + i));
  return b;
}
const chatOf = (group: string) => `-90000${TOPIC_GROUPS.findIndex((g) => g.key === group) + 1}`;
const threadOf = (key: string) => 100 + TOPIC_CATALOG.findIndex((t) => t.key === key);

interface Sent {
  url: string;
  body: Record<string, any>;
}
/** a pretend Telegram: records every request; `answer` decides each one */
function pretend(answer: () => number = () => 200) {
  const sent: Sent[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const status = answer();
    if (status === 200) sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response("{}", { status });
  }) as unknown as typeof fetch;
  return { sent, fetch: fetchImpl };
}
const run = (book: TopicBook | undefined, tg: ReturnType<typeof pretend>, at = NOW, token: string | null = "tg-test-token") => feedTopics(at, { book: book ?? filled(), token, fetch: tg.fetch, origin: ORIGIN });

async function notice(over: Record<string, unknown> = {}) {
  const n = await createNotification({ urgency: "orange", audience: "owner", kind: "run.stuck", title: "جولة الليل واقفة", body: "بانتظار حدا من 30 دقيقة.", href: "/tasks/night", key: `k${Math.random()}`, ...over } as never);
  return n;
}
const delivery = (ref: string) => rows("topicDelivery").find((r) => r.ref === ref);
const missingNotes = () => rows("notification").filter((n) => n.kind === "notify.topic_missing");

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("each type of message goes to the topic that carries its name", () => {
  it("a problem, a stock warning, an alert of the reading, a goal, a summary and an agent's own notice — every one to its own group and thread", async () => {
    await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    await notice({ kind: "stock.red", title: "«كمأة» بتكفي 5 أيام", href: "/products" });
    await notice({ kind: "backup.failed", title: "النسخة الاحتياطية متأخرة", href: "/ops" });
    await notice({ kind: null, source: "goals", title: "الهدف تحقق: 100 طلب", urgency: "yellow", href: "/numbers" });
    await notice({ kind: null, source: "mcp", key: "summary:2026-11-22", title: "ملخص اليوم جاهز", urgency: "yellow", href: "/numbers" });
    await notice({ kind: null, source: "mcp", key: "muse:day-1", title: "ملخص ميوز لليوم", urgency: "yellow", href: "/tasks" });
    await notice({ kind: null, source: "mcp", title: "لقطنا منتج رابح بالصين", urgency: "yellow", topic: "china_hunt", key: "mcp:china1", href: "/products" });
    const tg = pretend();
    const stats = await run(undefined, tg);
    expect(stats).toMatchObject({ sent: 7, missing: 0, failed: 0 });
    const to = (text: string) => tg.sent.find((s) => String(s.body.text).includes(text))!;
    expect(to("مهمة واقفة").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("problems") });
    expect(to("بتكفي 5 أيام").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("problems") });
    expect(to("النسخة الاحتياطية").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("problems") });
    expect(to("الهدف تحقق").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("reports") });
    expect(to("ملخص اليوم").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("reports") });
    expect(to("ملخص ميوز").body).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("muse_summaries") });
    // the agent named «صيد الصين»: another group, another thread
    expect(to("منتج رابح").body).toMatchObject({ chat_id: chatOf("research"), message_thread_id: threadOf("china_hunt") });
    // it goes through the bot's own address, never anywhere else
    expect(tg.sent.every((s) => s.url === "https://api.telegram.org/bottg-test-token/sendMessage")).toBe(true);
  });

  it("a decision goes to «الموافقات» as a notice and a link; there is no button, and the amount is not something to approve there", async () => {
    const a = await h.db.approval.create({ data: { id: "ap1", ref: "ap1", title: "تكبير «حرير 3» +20%", status: "pending", urgency: "red" } });
    await notice({ kind: "approval.new", urgency: "red", key: `approval:${a.id}`, source: "approval", title: "بدّها قرارك: تكبير «حرير 3» +20%", body: "الموافقة من الموقع بس", href: `/inbox/${encodeURIComponent(`approval:${a.id}`)}` });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(1);
    const m = tg.sent[0]!.body;
    expect(m).toMatchObject({ chat_id: chatOf("management"), message_thread_id: threadOf("approvals") });
    expect(m.text).toContain("بدّها قرارك");
    expect(m.text).toContain(`${ORIGIN}/inbox/${encodeURIComponent("approval:ap1")}`);
    expect(m.text).toContain("الموافقة من الموقع بس");
    expect(m).not.toHaveProperty("reply_markup");
  });

  it("a decision that was already answered is not told", async () => {
    await h.db.approval.create({ data: { id: "ap2", ref: "ap2", title: "x", status: "approved", urgency: "red" } });
    const n = await notice({ kind: "approval.new", urgency: "red", key: "approval:ap2", source: "approval", title: "بدّها قرارك: شي" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(0);
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "skipped", lastError: "decided" });
  });

  it("a message for another person is not for a topic; a bell-only notice and the notice that only says «جاهز» are not either", async () => {
    await notice({ audience: "abdullah", kind: "run.missed", title: "مهمتك فاتت" });
    await notice({ kind: "report.morning", title: "تقرير الصبح جاهز" });
    await notice({ kind: null, urgency: "yellow", title: "خبر صغير" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(0);
  });
});

describe("a topic that is not set sends nothing, goes nowhere else, and says «ناقص» once", () => {
  it("the problems topic has no number: the problem is not told to any other topic or group, and the bell says exactly which topic", async () => {
    const book = filled();
    delete book.threads.problems;
    const n = await notice({ kind: "run.failed", title: "جولة الليل فشلت" });
    const tg = pretend();
    const stats = await run(book, tg);
    expect(tg.sent).toHaveLength(0);
    expect(stats.missing).toBe(1);
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "missing" });
    const note = missingNotes();
    expect(note).toHaveLength(1);
    expect(note[0]).toMatchObject({ title: "ناقص: توبيك «المشاكل» — ضيفه من الإعدادات ← تيليجرام", href: "/settings/notifications#telegram", audience: "owner" });
    // told again by the next pass? no: one note per topic
    await notice({ kind: "run.failed", title: "جولة تانية فشلت" });
    await run(book, tg, min(2));
    expect(missingNotes()).toHaveLength(1);
    expect(tg.sent).toHaveLength(0);
  });

  it("the group's chat is missing: the same, for every topic of that group", async () => {
    const book = filled();
    delete book.chats.management;
    await notice({ kind: "stock.red", title: "مخزون قليل" });
    const tg = pretend();
    await run(book, tg);
    expect(tg.sent).toHaveLength(0);
    expect(missingNotes()[0]!.title).toBe("ناقص: توبيك «المشاكل» — ضيفه من الإعدادات ← تيليجرام");
  });

  it("the register was never saved: nothing is sent anywhere, and the owner is told once per topic that has something waiting", async () => {
    await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    await notice({ kind: "approval.new", urgency: "red", key: "approval:x", source: "approval", title: "بدّها قرارك" });
    const tg = pretend();
    await run(emptyBook(), tg);
    expect(tg.sent).toHaveLength(0);
    expect(missingNotes().map((n) => n.title).sort()).toEqual(["ناقص: توبيك «المشاكل» — ضيفه من الإعدادات ← تيليجرام", "ناقص: توبيك «الموافقات» — ضيفه من الإعدادات ← تيليجرام"].sort());
    expect(rows("topicDelivery").every((r) => r.status === "missing")).toBe(true);
  });

  it("the sender of a report says the sentence as the answer, and tells the owner once", async () => {
    const tg = pretend();
    const r = await sendReport("تقارير وأداء", "تقرير الأسبوع", { book: emptyBook(), token: "tg", fetch: tg.fetch });
    expect(r).toMatchObject({ ok: false, missing: true, retryable: false, error: "ناقص: توبيك «تقارير وأداء» — ضيفه من الإعدادات ← تيليجرام" });
    await sendReport("تقارير وأداء", "تقرير تاني", { book: emptyBook(), token: "tg", fetch: tg.fetch });
    expect(tg.sent).toHaveLength(0);
    expect(missingNotes()).toHaveLength(1);
  });
});

describe("once, only what is fresh, never customer data", () => {
  it("a message is told once: the next pass sends nothing", async () => {
    await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    const tg = pretend();
    expect((await run(undefined, tg)).sent).toBe(1);
    expect((await run(undefined, tg, min(1))).sent).toBe(0);
    expect(tg.sent).toHaveLength(1);
  });

  it("two workers at once: the second finds the row taken and sends nothing", async () => {
    const n = await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    await h.db.topicDelivery.create({ data: { ref: `n:${n.id}`, topic: "problems", status: "sending", nextTryAt: min(5) } });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(0);
  });

  it("nothing from before the day the register was saved, and nothing older than a day", async () => {
    const old = await notice({ kind: "run.stuck", title: "قديمة" });
    rows("notification").find((r) => r.id === old.id)!.createdAt = new Date("2026-11-19T10:00:00Z");
    const stale = await notice({ kind: "run.stuck", title: "عمرها يومين" });
    rows("notification").find((r) => r.id === stale.id)!.createdAt = new Date(NOW.getTime() - 25 * 3_600_000);
    await notice({ kind: "run.stuck", title: "جديدة" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent.map((s) => String(s.body.text))).toHaveLength(1);
    expect(String(tg.sent[0]!.body.text)).toContain("جديدة");
  });

  it("a message with a customer's phone in it is never sent: the row says «private»", async () => {
    const n = await notice({ kind: "run.stuck", title: "مهمة الزبون 0791234567 واقفة" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(0);
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "private" });
  });

  it("sendToTopic refuses private text too, whoever asks; and no answer ever carries the bot's key", async () => {
    const tg = pretend();
    const r = await sendToTopic("المشاكل", "الزبون أحمد رقمه 0791234567", { book: filled(), token: "tg-secret-token-xyz", fetch: tg.fetch });
    expect(r).toMatchObject({ ok: false, retryable: false });
    expect(tg.sent).toHaveLength(0);
    const down = pretend(() => 500);
    const f = await sendToTopic("المشاكل", "نص عادي", { book: filled(), token: "tg-secret-token-xyz", fetch: down.fetch });
    expect(f).toMatchObject({ ok: false, retryable: true, missing: false });
    expect(JSON.stringify(f)).not.toContain("tg-secret-token-xyz");
    expect(f.ok ? "" : f.error).toBe("تيليجرام نفسه وقتها معلّق (500)");
  });
});

describe("a failure is kept and tried again on the ladder", () => {
  it("1 minute, then 5, then 15, then 60; a success on the way ends it; the end says so in the bell", async () => {
    const n = await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    let status = 500;
    const tg = pretend(() => status);
    await run(undefined, tg, NOW);
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "failed", attempts: 1, lastError: "تيليجرام نفسه وقتها معلّق (500)" });
    // not before its time
    await run(undefined, tg, min(0.5));
    expect(delivery(`n:${n.id}`)!.attempts).toBe(1);
    // its time: it comes back and works
    status = 200;
    await run(undefined, tg, min(2));
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "sent", nextTryAt: null });
    expect(tg.sent).toHaveLength(1);
  });

  it("when every try fails it stops, and the owner's bell says it", async () => {
    const n = await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    const tg = pretend(() => 500);
    let at = NOW;
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++) {
      await run(undefined, tg, at);
      at = new Date(at.getTime() + 2 * 3_600_000);
    }
    expect(delivery(`n:${n.id}`)).toMatchObject({ status: "gave_up", attempts: MAX_ATTEMPTS });
    expect(rows("notification").filter((x) => x.key === `topic.failed:n:${n.id}`)).toHaveLength(1);
  });

  it("the bot has no key: nothing leaves, the owner is told once, and the messages go the minute the key is saved", async () => {
    await notice({ kind: "run.stuck", title: "مهمة واقفة" });
    const tg = pretend();
    const first = await run(undefined, tg, NOW, null);
    expect(first.waiting).toBe(1);
    await run(undefined, tg, min(1), null);
    expect(rows("notification").filter((n) => n.key === "topic.token")).toHaveLength(1);
    expect(tg.sent).toHaveLength(0);
    await run(undefined, tg, min(2), "tg-test-token");
    expect(tg.sent).toHaveLength(1);
  });
});

describe("many at once, and the hourly digest", () => {
  it("more than three for one topic come as one message: a line each and one link", async () => {
    for (let i = 0; i < 5; i++) await notice({ kind: "stock.red", title: `مخزون ${i} قليل` });
    const tg = pretend();
    const stats = await run(undefined, tg);
    expect(stats.sent).toBe(5);
    expect(tg.sent).toHaveLength(1);
    expect(String(tg.sent[0]!.body.text)).toContain("5 إشعارات جديدة");
    expect(tg.sent[0]!.body.message_thread_id).toBe(threadOf("problems"));
  });

  it("three or fewer go one by one", async () => {
    for (let i = 0; i < 3; i++) await notice({ kind: "stock.red", title: `مخزون ${i} قليل` });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(3);
  });

  it("«فاتت» and «فشلت» are one digest an hour, never one per job — and the hour is kept", async () => {
    await notice({ kind: "run.missed", title: "الجولة 1 فاتت", href: "/tasks/a" });
    await notice({ kind: "run.missed", title: "الجولة 2 فاتت", href: "/tasks/b" });
    await notice({ kind: "run.failed", title: "الجولة 3 فشلت", href: "/tasks/c" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(1);
    expect(String(tg.sent[0]!.body.text)).toContain("فشلت");
    expect(tg.sent[0]!.body.message_thread_id).toBe(threadOf("problems"));
    // another one a few minutes later waits for the hour
    await notice({ kind: "run.missed", title: "الجولة 4 فاتت", href: "/tasks/d" });
    await run(undefined, tg, min(5));
    expect(tg.sent).toHaveLength(1);
  });
});

describe("the result of a task goes where the task chose", () => {
  const wf = (key: string, over: Record<string, unknown> = {}) => h.db.workflow.create({ data: { id: key, key, name: `مهمة ${key}`, archivedAt: null, resultTopic: null, ...over } });
  const doneRun = (id: string, workflowId: string, summary: string | null) => h.db.workflowRun.create({ data: { id, workflowId, ref: id, status: "ok", summary, finishedAt: min(-3), startedAt: min(-10) } });

  it("a finished run is told to the topic its task chose, with the run's one line and a link to the run", async () => {
    await wf("temu", { resultTopic: "china_hunt" });
    await doneRun("r1", "temu", "لقينا 4 منتجات رابحة");
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(1);
    expect(tg.sent[0]!.body).toMatchObject({ chat_id: chatOf("research"), message_thread_id: threadOf("china_hunt") });
    expect(String(tg.sent[0]!.body.text)).toContain("مهمة temu خلصت");
    expect(String(tg.sent[0]!.body.text)).toContain("لقينا 4 منتجات رابحة");
    expect(String(tg.sent[0]!.body.text)).toContain(`${ORIGIN}/tasks/temu/runs/r1`);
    await run(undefined, tg, min(1));
    expect(tg.sent).toHaveLength(1);
  });

  it("a task that chose no topic tells nothing here; a task whose topic is not set says «ناقص» and sends nothing", async () => {
    await wf("plain");
    await doneRun("r2", "plain", "تمام");
    await wf("late", { resultTopic: "bank" });
    const book = filled();
    delete book.threads.china_hunt;
    await wf("china", { resultTopic: "china_hunt" });
    await doneRun("r3", "china", "تمام");
    const tg = pretend();
    await run(book, tg);
    expect(tg.sent).toHaveLength(0);
    expect(missingNotes()[0]!.title).toBe("ناقص: توبيك «صيد الصين» — ضيفه من الإعدادات ← تيليجرام");
  });

  it("a run's line with a customer's phone is dropped: the run is still told, without it", async () => {
    await wf("temu2", { resultTopic: "idea_hunt" });
    await doneRun("r4", "temu2", "الزبون 0791234567 رد");
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(1);
    expect(String(tg.sent[0]!.body.text)).not.toContain("0791234567");
    expect(String(tg.sent[0]!.body.text)).toContain("مهمة temu2 خلصت");
  });

  it("a task's own message with no result topic chosen is told once per task: «ناقص: توبيك نتيجة …»", async () => {
    await wf("night", { name: "جولة الليل" });
    await notice({ kind: null, source: "workflow", key: "run:aaa", urgency: "yellow", title: "جولة الليل خلصت", href: "/tasks/night" });
    await notice({ kind: null, source: "workflow", key: "run:bbb", urgency: "yellow", title: "جولة الليل خلصت", href: "/tasks/night" });
    const tg = pretend();
    await run(undefined, tg);
    expect(tg.sent).toHaveLength(0);
    const m = missingNotes();
    expect(m).toHaveLength(1);
    expect(m[0]!.title).toBe("ناقص: توبيك نتيجة «جولة الليل» — اختاره من صفحة المهمة");
  });

  it("sendTaskResult: a task with no topic refuses in the same words; with one it sends to it", async () => {
    await wf("t1");
    await expect(sendTaskResult("t1", "نتيجة", { book: filled(), token: "tg" })).rejects.toBeInstanceOf(TopicRefusal);
    await expect(sendTaskResult("t1", "نتيجة", { book: filled(), token: "tg" })).rejects.toThrow("ناقص: توبيك نتيجة «مهمة t1» — اختاره من صفحة المهمة");
    await wf("t2", { resultTopic: "bank" });
    await h.db.workflow.update({ where: { key: "t2" }, data: { resultTopic: "clip_bank" } });
    const tg = pretend();
    await sendTaskResult("t2", "نتيجة", { book: filled(), token: "tg", fetch: tg.fetch });
    expect(tg.sent[0]!.body).toMatchObject({ chat_id: chatOf("clips"), message_thread_id: threadOf("clip_bank") });
    // Telegram not answering is a retry; the topic not set is not
    const down = pretend(() => 500);
    await expect(sendTaskResult("t2", "نتيجة", { book: filled(), token: "tg", fetch: down.fetch })).rejects.not.toBeInstanceOf(TopicRefusal);
    const b = filled();
    delete b.threads.clip_bank;
    await expect(sendTaskResult("t2", "نتيجة", { book: b, token: "tg", fetch: tg.fetch })).rejects.toBeInstanceOf(TopicRefusal);
  });
});
