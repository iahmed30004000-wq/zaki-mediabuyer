/**
 * T9 · D168 — the Telegram topics, the pure half: which topic carries which name, where each kind of message goes, what the site says when a topic is not set, the register as the screen saves it, the lines the owner
 * may paste, and that the Telegram door carries the topic number (`message_thread_id`). Every number in this file is made up (no real chat, no real topic): the real ones are written from the settings screen and
 * live only in the owner's database.
 */
import { describe, expect, it } from "vitest";
import { sendTelegram } from "@/adapters/telegram";
import {
  TOPIC,
  TOPIC_CATALOG,
  TOPIC_GROUPS,
  checkBook,
  combinedMessage,
  emptyBook,
  groupRows,
  knownTopic,
  mergeBook,
  missingTopicSentence,
  nameKey,
  noticeMessage,
  normalizeBook,
  parseTopicsText,
  resolveTopic,
  topicName,
  topicOfNotice,
  topicRows,
  type TopicBook,
} from "@/core/telegram-topics";

const NOW = new Date("2026-12-03T10:00:00.000Z");
/** a register with made-up numbers: every group has a chat, every topic a thread */
function filled(): TopicBook {
  const b = emptyBook();
  b.since = "2026-12-01T00:00:00.000Z";
  TOPIC_GROUPS.forEach((g, i) => (b.chats[g.key] = `-90000${i + 1}`));
  TOPIC_CATALOG.forEach((t, i) => (b.threads[t.key] = 100 + i));
  return b;
}
const facts = (over: Partial<Parameters<typeof topicOfNotice>[0]> = {}) => ({ audience: "owner", kind: null, source: "x", key: null, urgency: "yellow", ...over });

describe("the topics the owner asked for, by the names they carry", () => {
  it("19 topics in 4 groups, every name as the owner wrote it", () => {
    expect(TOPIC_GROUPS.map((g) => g.name)).toEqual(["الادارة", "أبحاث", "انتاج المقاطع", "صحة بلس"]);
    const by = (g: string) => TOPIC_CATALOG.filter((t) => t.group === g).map((t) => t.name);
    expect(by("management")).toEqual(["ملخصات ميوز", "الموافقات", "تقارير وأداء", "المشاكل", "رادار", "نشرة السوق", "المؤثرين", "الموردين", "طلبات البنات", "رسالة المسا للفريق", "ملاحظة المشرفة"]);
    expect(by("research")).toEqual(["ترندات انستا", "بحث المنتجات", "صيد الصين", "صيد الأفكار", "تيك توك"]);
    expect(by("clips")).toEqual(["روابط فيديوهات التيست", "بنك المقاطع"]);
    expect(by("sehha")).toEqual(["فريق التأكيد"]);
    expect(TOPIC_CATALOG).toHaveLength(19);
    expect(new Set(TOPIC_CATALOG.map((t) => t.key)).size).toBe(19);
  });

  it("an empty register has the topics and no numbers: every one is «ناقص», the group's number first", () => {
    const rows = topicRows(emptyBook());
    expect(rows).toHaveLength(19);
    expect(rows.every((r) => r.gap === "رقم الجروب ورقم التوبيك")).toBe(true);
    expect(groupRows(emptyBook()).every((g) => g.chatId === null)).toBe(true);
  });

  it("a topic is ready only with both numbers; the gap says which one is missing", () => {
    const b = emptyBook();
    b.chats.management = "-900001";
    b.threads.problems = 7;
    b.threads.approvals = 8;
    const by = Object.fromEntries(topicRows(b).map((r) => [r.key, r.gap]));
    expect(by.problems).toBeNull();
    expect(by.muse_summaries).toBe("رقم التوبيك");
    expect(by.tiktok).toBe("رقم الجروب ورقم التوبيك");
    b.threads.tiktok = 3;
    expect(Object.fromEntries(topicRows(b).map((r) => [r.key, r.gap])).tiktok).toBe("رقم الجروب");
  });

  it("names are compared the way people type them (the hamza, the ta marbuta, the spaces)", () => {
    expect(nameKey("  صيد   الأفكار ")).toBe(nameKey("صيد الافكار"));
    expect(nameKey("رادار")).toBe(nameKey("رادار"));
    expect(knownTopic(emptyBook(), "صيد الافكار")).toBe(true);
    expect(knownTopic(emptyBook(), "مشاكل")).toBe(false);
  });
});

describe("finding a topic, and the sentence when it is not set", () => {
  it("a set topic resolves by key or by the name it carries, to its own group's chat and its own thread", () => {
    const b = filled();
    const byKey = resolveTopic(b, TOPIC.problems);
    const byName = resolveTopic(b, "المشاكل");
    expect(byKey).toMatchObject({ ok: true, name: "المشاكل", chatId: "-900001" });
    expect(byName).toEqual(byKey);
    const china = resolveTopic(b, "صيد الصين");
    expect(china).toMatchObject({ ok: true, chatId: "-900002" });
  });

  it("not set → «ناقص: توبيك «…» — ضيفه من الإعدادات ← تيليجرام», and nothing else is picked instead", () => {
    const b = emptyBook();
    b.chats.management = "-900001";
    const r = resolveTopic(b, TOPIC.reports);
    expect(r).toMatchObject({ ok: false, name: "تقارير وأداء", missing: "ناقص: توبيك «تقارير وأداء» — ضيفه من الإعدادات ← تيليجرام", gap: "رقم التوبيك" });
    expect(missingTopicSentence("المشاكل")).toBe("ناقص: توبيك «المشاكل» — ضيفه من الإعدادات ← تيليجرام");
  });

  it("a name nobody knows is «ناقص» too (it is never matched loosely to another topic)", () => {
    const r = resolveTopic(filled(), "اسم ما حدا بيعرفه");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missing).toContain("ناقص: توبيك «اسم ما حدا بيعرفه»");
  });

  it("the name of a key, and an unknown key as it is", () => {
    expect(topicName(emptyBook(), "problems")).toBe("المشاكل");
    expect(topicName(emptyBook(), "zzz")).toBe("zzz");
  });
});

describe("which topic each kind of message goes to", () => {
  it("a decision → «الموافقات»; a problem → «المشاكل»; a goal or a summary → «تقارير وأداء»", () => {
    expect(topicOfNotice(facts({ kind: "approval.new", urgency: "red" }))).toEqual({ topic: "approvals" });
    for (const kind of ["run.stuck", "run.missed", "run.failed", "run.lost", "stock.red", "backup.failed", "worker.down", "sync.failed", "agent.silent", "agent.unlinked", "alert.token"]) {
      expect(topicOfNotice(facts({ kind, urgency: "orange" }))).toEqual({ topic: "problems" });
    }
    expect(topicOfNotice(facts({ source: "goals", urgency: "orange" }))).toEqual({ topic: "reports" });
    expect(topicOfNotice(facts({ key: "summary:day", urgency: "yellow" }))).toEqual({ topic: "reports" });
    expect(topicOfNotice(facts({ key: "metric:roas", urgency: "yellow" }))).toEqual({ topic: "reports" });
    expect(topicOfNotice(facts({ source: "stock" }))).toEqual({ topic: "problems" });
  });

  it("Muse's own summary (an agent's notice whose key starts «muse:») → «ملخصات ميوز»", () => {
    expect(topicOfNotice(facts({ key: "muse:day-2026-12-03", urgency: "yellow" }))).toEqual({ topic: "muse_summaries" });
  });

  it("the notice that only says «جاهز» is covered by the report itself; plain news stays in the bell", () => {
    expect(topicOfNotice(facts({ kind: "report.morning" }))).toEqual({ topic: null, why: "covered" });
    expect(topicOfNotice(facts({ kind: "run.done" }))).toEqual({ topic: null, why: "covered" });
    expect(topicOfNotice(facts({ urgency: "yellow" }))).toEqual({ topic: null, why: "bell" });
    expect(topicOfNotice(facts({ kind: "notify.topic_missing", urgency: "red" }))).toEqual({ topic: null, why: "bell" });
  });

  it("a notice that names its topic goes there (a task's choice, an agent's choice) — before every rule above", () => {
    expect(topicOfNotice(facts({ kind: "run.stuck", urgency: "red", topic: "china_hunt" }))).toEqual({ topic: "china_hunt" });
  });

  it("a message for another person stays on his own chat, whatever it says; and the task's own message with no topic chosen says so", () => {
    expect(topicOfNotice(facts({ audience: "abdullah", kind: "run.missed", urgency: "red", topic: "problems" }))).toEqual({ topic: null, why: "personal" });
    expect(topicOfNotice(facts({ source: "workflow", key: "run:abc", urgency: "yellow" }))).toEqual({ topic: null, why: "unset_result" });
  });

  it("a decision's message is a title and a link to the site — never a button, never an amount to approve from Telegram", () => {
    const text = noticeMessage({ urgency: "red", title: "بدّها قرارك: تكبير «حرير 3» +20%", body: "الموافقة من الموقع بس", href: "/inbox/approval%3Aa1" }, "https://mb.example.test");
    expect(text).toContain("https://mb.example.test/inbox/approval%3Aa1");
    expect(text).toContain("الموافقة من الموقع بس");
    expect(text).not.toMatch(/reply_markup|callback|وافق\b/);
  });

  it("a link that is not inside the site falls back to the site's front page (nothing else is ever linked)", () => {
    expect(noticeMessage({ urgency: "orange", title: "x", body: null, href: "//evil.test/x" }, "https://mb.example.test")).toContain("https://mb.example.test/");
    expect(noticeMessage({ urgency: "orange", title: "x", body: null, href: "https://evil.test/x" }, "https://mb.example.test")).not.toContain("evil");
  });

  it("many at once are one message: a line each, one link", () => {
    const text = combinedMessage(Array.from({ length: 20 }, (_, i) => ({ urgency: "orange", title: `مشكلة ${i}` })), "https://mb.example.test");
    expect(text.split("\n")[0]).toBe("20 إشعارات جديدة:");
    expect(text).toContain("… و5 كمان");
    expect(text.endsWith("https://mb.example.test/")).toBe(true);
  });
});

describe("the register the screen saves", () => {
  it("is checked: a group's number is negative, a topic's is a whole number above zero, `since` is set on the first save and kept after", () => {
    const first = checkBook({ chats: { management: "-900001" }, threads: { problems: "14" } }, emptyBook(), NOW);
    expect(first).toMatchObject({ ok: true });
    if (!first.ok) return;
    expect(first.book.since).toBe(NOW.toISOString());
    expect(first.book.threads.problems).toBe(14);
    const again = checkBook({ chats: { management: "-900001" }, threads: { problems: 14 }, since: "1999-01-01" }, first.book, new Date(NOW.getTime() + 86_400_000));
    expect(again).toMatchObject({ ok: true });
    if (again.ok) expect(again.book.since).toBe(NOW.toISOString());
  });

  it("refuses what is not a number, a positive group number, a repeated group number, a repeated topic number in one group — in words that never repeat the number", () => {
    const bad = (input: unknown) => {
      const r = checkBook(input, emptyBook(), NOW);
      expect(r.ok).toBe(false);
      return r.ok ? "" : r.error;
    };
    expect(bad({ chats: { management: "@mychannel" } })).toContain("رقم المحادثة");
    expect(bad({ chats: { management: "900001" } })).toContain("لازم يبدأ بإشارة -");
    expect(bad({ chats: { management: "-900001", research: "-900001" } })).toContain("نفس رقم الجروب");
    expect(bad({ chats: { nope: "-900001" } })).toContain("جروب مش موجود");
    expect(bad({ threads: { problems: "abc" } })).toContain("رقم صحيح");
    expect(bad({ threads: { problems: "0" } })).toContain("رقم صحيح");
    expect(bad({ threads: { problems: 5, approvals: 5 } })).toContain("رقم التوبيك مكرر");
    expect(bad({ threads: { nope: 5 } })).toContain("توبيك مش موجود");
    expect(bad(null)).toContain("الجدول مش مفهوم");
    expect(bad({ chats: { management: "-900001", research: "-900001" } })).not.toContain("900001");
  });

  it("the same topic number in two different groups is fine (a number is only inside its group)", () => {
    expect(checkBook({ chats: { management: "-900001", research: "-900002" }, threads: { problems: 5, china_hunt: 5 } }, emptyBook(), NOW)).toMatchObject({ ok: true });
  });

  it("the owner's own group and topic (a person's name, say) are saved with the rest, and found by name", () => {
    const r = checkBook({ groups: [{ key: "g1", name: "جروب فلان" }], topics: [{ key: "t1", name: "طلبات فلان", group: "g1" }], chats: { g1: "-900009" }, threads: { t1: 3 } }, emptyBook(), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(resolveTopic(r.book, "طلبات فلان")).toMatchObject({ ok: true, chatId: "-900009", threadId: 3 });
    expect(groupRows(r.book).at(-1)).toMatchObject({ name: "جروب فلان", custom: true });
  });

  it("refuses a repeated name, a topic of a group that is not there, and marks in a name", () => {
    expect(checkBook({ groups: [{ key: "g1", name: "الادارة" }] }, emptyBook(), NOW)).toMatchObject({ ok: false });
    expect(checkBook({ topics: [{ key: "t1", name: "المشاكل", group: "management" }] }, emptyBook(), NOW)).toMatchObject({ ok: false });
    expect(checkBook({ topics: [{ key: "t1", name: "تاني", group: "g9" }] }, emptyBook(), NOW)).toMatchObject({ ok: false });
    expect(checkBook({ groups: [{ key: "g1", name: "a<b" }] }, emptyBook(), NOW)).toMatchObject({ ok: false });
  });

  it("whatever is stored is read kindly: a broken value is «nothing set», never a crash", () => {
    expect(normalizeBook(null)).toEqual(emptyBook());
    expect(normalizeBook("x")).toEqual(emptyBook());
    expect(normalizeBook({ chats: { management: "abc", research: "-900002" }, threads: { problems: -4, approvals: 9, x: "5" }, since: "nope" })).toEqual({ ...emptyBook(), chats: { research: "-900002" }, threads: { approvals: 9 } });
  });
});

describe("pasting the register as lines", () => {
  const TEXT = [
    "الادارة (chat -900001): ملخصات ميوز 11 · الموافقات 12 · تقارير وأداء 13",
    "أبحاث (chat -900002): ترندات انستا 2 · بحث المنتجات 4",
    "انتاج المقاطع: روابط فيديوهات التيست 31",
    "مجموعة جديدة (chat -900003): 77",
    "ترتيب: T8 ← T9 ← T10",
  ].join("\n");

  it("known groups and topics are matched by name; the numbers go to the right place", () => {
    const patch = parseTopicsText(TEXT, emptyBook());
    expect(patch.chats).toMatchObject({ management: "-900001", research: "-900002" });
    expect(patch.threads).toMatchObject({ muse_summaries: 11, approvals: 12, reports: 13, insta_trends: 2, product_research: 4, test_video_links: 31 });
  });

  it("a group with only a number is a group with one topic of its own name; a line that is not a register line is skipped (no junk group)", () => {
    const patch = parseTopicsText(TEXT, emptyBook());
    expect(patch.groups).toHaveLength(1);
    expect(patch.groups[0]!.name).toBe("مجموعة جديدة");
    expect(patch.topics).toHaveLength(1);
    expect(patch.topics[0]).toMatchObject({ name: "مجموعة جديدة", group: patch.groups[0]!.key });
    expect(patch.threads[patch.topics[0]!.key]).toBe(77);
    expect(patch.groups.some((g) => g.name.includes("ترتيب"))).toBe(false);
  });

  it("the paste is merged over the saved register: what it says wins, what it does not say stays; and what comes out passes the same check as a save", () => {
    const saved = filled();
    const patch = parseTopicsText("الادارة (chat -900077): الموافقات 999", saved);
    const merged = mergeBook(saved, patch);
    expect(merged.chats.management).toBe("-900077");
    expect(merged.threads.approvals).toBe(999);
    expect(merged.threads.problems).toBe(saved.threads.problems);
    expect(merged.since).toBe(saved.since);
    expect(checkBook({ ...merged }, saved, NOW)).toMatchObject({ ok: true });
  });

  it("a name that is not a name of a topic is said in words, without the number", () => {
    const patch = parseTopicsText("الادارة: !!!@@@ 4455", emptyBook());
    expect(patch.notes.join(" ")).not.toContain("4455");
    expect(patch.threads).toEqual({});
  });
});

describe("the Telegram door carries the topic", () => {
  const record = () => {
    const calls: Record<string, unknown>[] = [];
    const fetchImpl = (async (_u: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  it("with a topic: message_thread_id is sent with the chat; without one the body is as it always was", async () => {
    const a = record();
    await sendTelegram({ token: "tg-test", chatId: "-900001", threadId: 14, fetch: a.fetchImpl }, "مرحبا");
    expect(a.calls[0]).toMatchObject({ chat_id: "-900001", message_thread_id: 14, text: "مرحبا" });
    const b = record();
    await sendTelegram({ token: "tg-test", chatId: "42", fetch: b.fetchImpl }, "مرحبا");
    expect(b.calls[0]).not.toHaveProperty("message_thread_id");
  });

  it("a long message in parts goes every part to the same topic", async () => {
    const a = record();
    await sendTelegram({ token: "tg-test", chatId: "-900001", threadId: 9, fetch: a.fetchImpl }, Array.from({ length: 700 }, (_, i) => `سطر رقم ${i} فيه كلام طويل شوي`).join("\n"));
    expect(a.calls.length).toBeGreaterThan(1);
    expect(a.calls.every((c) => c.message_thread_id === 9)).toBe(true);
  });
});
