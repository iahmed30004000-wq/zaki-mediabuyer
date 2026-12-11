/**
 * D238 · a run's page links to the Telegram message its result was posted in («النتيجة على تيليجرام»), built only from the ids Telegram gave back; a run that was not posted says so — never a guess.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jobRow } from "./helpers/fake-db";

const h = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof import("./helpers/fake-db").makeFakeDb> }));
vi.mock("@/server/db", async () => {
  const { makeFakeDb, addUsers } = await import("./helpers/fake-db");
  h.db = addUsers(makeFakeDb());
  return { db: h.db };
});
vi.mock("@/server/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/reports", () => ({ loadReports: async () => [] }));
vi.mock("@/server/directory", () => ({ directoryNames: async () => ({ claude: "كلود" }) }));
vi.mock("@/lib/day-view", () => ({ loadDay: async () => null }));
vi.mock("@/lib/jobs-view", () => ({ loadJobs: async () => [] }));

import { sendTelegram } from "@/adapters/telegram";
import { telegramMessageUrl } from "@/core/telegram-link";
import { TOPIC_CATALOG, TOPIC_GROUPS, emptyBook, type TopicBook } from "@/core/telegram-topics";
import { feedTopics } from "@/jobs/topic-feed";
import { loadRunPage } from "@/lib/tasks-view";
import { sendTaskResult } from "@/server/topics";

type Rows = Record<string, any>[];
const rows = (name: string): Rows => (h.db as unknown as Record<string, { rows: Rows }>)[name]!.rows;
const NOW = new Date("2026-11-22T10:00:00.000Z");
const ORIGIN = "https://mb.example.test";

/** made-up supergroup ids (`-100…`) so a link can be built; thread = 100 + its place in the catalog */
function filled(): TopicBook {
  const b = emptyBook();
  b.since = "2026-11-20T00:00:00.000Z";
  TOPIC_GROUPS.forEach((g, i) => (b.chats[g.key] = `-1001234500${i + 1}`));
  TOPIC_CATALOG.forEach((t, i) => (b.threads[t.key] = 100 + i));
  return b;
}
const chatOf = (group: string) => `-1001234500${TOPIC_GROUPS.findIndex((g) => g.key === group) + 1}`;
const threadOf = (key: string) => 100 + TOPIC_CATALOG.findIndex((t) => t.key === key);

/** a pretend Telegram that numbers its messages from 500 (or says nothing about the number) */
function pretend(withId = true) {
  let next = 500;
  const sent: { body: Record<string, any> }[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    sent.push({ body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ ok: true, result: withId ? { message_id: next++ } : {} }), { status: 200 });
  }) as unknown as typeof fetch;
  return { sent, fetch: fetchImpl };
}

async function seed(key: string, resultTopic: string | null) {
  const wf = await h.db.workflow.create({ data: { ...jobRow(key, ["s1"], { domain: "ops" }), resultTopic } });
  const run = await h.db.workflowRun.create({ data: { workflowId: wf.id, ref: `ref-${key}`, status: "ok", startedAt: new Date("2026-11-22T09:50:00Z"), finishedAt: new Date("2026-11-22T09:57:00Z"), summary: "لقينا منتجين" } });
  return { wf, run };
}

beforeEach(() => {
  for (const t of Object.values(h.db)) if (t && typeof t === "object" && "rows" in t) (t as { rows: unknown[] }).rows.length = 0;
});

describe("the address", () => {
  it("is built from the three ids and nothing else; no id or a group that has no link gives null", () => {
    expect(telegramMessageUrl("-100123456", 7, 99)).toBe("https://t.me/c/123456/7/99");
    expect(telegramMessageUrl("-100123456", 0, 99)).toBe("https://t.me/c/123456/99");
    expect(telegramMessageUrl("-100123456", null, 99)).toBe("https://t.me/c/123456/99");
    expect(telegramMessageUrl("-100123456", 7, null)).toBeNull();
    expect(telegramMessageUrl("-100123456", 7, 0)).toBeNull();
    expect(telegramMessageUrl("-555", 7, 99)).toBeNull(); // an ordinary group: Telegram has no link to its messages
    expect(telegramMessageUrl(null, 7, 99)).toBeNull();
    expect(telegramMessageUrl("-100abc", 7, 99)).toBeNull();
  });
  it("sendTelegram gives back the id of the (first part of the) message", async () => {
    const tg = pretend();
    expect(await sendTelegram({ token: "tg-test", chatId: "-1001", fetch: tg.fetch }, "مرحبا")).toEqual({ messageId: 500 });
    expect(await sendTelegram({ token: "tg-test", chatId: "-1001", fetch: pretend(false).fetch }, "مرحبا")).toEqual({ messageId: null });
  });
});

describe("a run's result that the site posted", () => {
  it("the feed keeps where it landed, and the run page links to it", async () => {
    const { run } = await seed("temu", "china_hunt");
    const tg = pretend();
    await feedTopics(NOW, { book: filled(), token: "tg-test", fetch: tg.fetch, origin: ORIGIN });
    expect(rows("topicDelivery").find((r) => r.ref === `r:${run.id}`)).toMatchObject({ status: "sent", chatId: chatOf("research"), threadId: threadOf("china_hunt"), messageId: 500 });
    const page = await loadRunPage("temu", run.id as string, null, NOW);
    expect(page?.telegramUrl).toBe(`https://t.me/c/${chatOf("research").slice(4)}/${threadOf("china_hunt")}/500`);
  });

  it("a run the site did not post (no topic chosen) has no link", async () => {
    const { run } = await seed("quiet", null);
    await feedTopics(NOW, { book: filled(), token: "tg-test", fetch: pretend().fetch, origin: ORIGIN });
    expect((await loadRunPage("quiet", run.id as string, null, NOW))?.telegramUrl).toBeNull();
  });

  it("a post whose message id Telegram did not give is not linked (not guessed)", async () => {
    const { run } = await seed("noid", "china_hunt");
    await feedTopics(NOW, { book: filled(), token: "tg-test", fetch: pretend(false).fetch, origin: ORIGIN });
    expect(rows("topicDelivery").find((r) => r.ref === `r:${run.id}`)).toMatchObject({ status: "sent", messageId: null });
    expect((await loadRunPage("noid", run.id as string, null, NOW))?.telegramUrl).toBeNull();
  });

  it("a step that tells Telegram keeps its message for that run, and the run page links to it", async () => {
    const { run } = await seed("step", "clip_bank");
    await sendTaskResult("step", "نتيجة", { book: filled(), token: "tg-test", fetch: pretend().fetch }, `ref-step`);
    expect(rows("topicDelivery").find((r) => r.ref === "s:step:ref-step")).toMatchObject({ status: "sent", messageId: 500 });
    expect((await loadRunPage("step", run.id as string, null, NOW))?.telegramUrl).toMatch(/^https:\/\/t\.me\/c\/\d+\/\d+\/500$/);
  });

  it("a role that may not read the job's result is not given the link either", async () => {
    const { run } = await seed("ops-only", "china_hunt");
    await feedTopics(NOW, { book: filled(), token: "tg-test", fetch: pretend().fetch, origin: ORIGIN });
    expect((await loadRunPage("ops-only", run.id as string, "ADS_MANAGER", NOW))?.telegramUrl).toBeNull();
  });
});
