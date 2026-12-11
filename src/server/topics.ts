/**
 * THE TELEGRAM TOPICS, the server half (T9 · D168; the rules are src/core/telegram-topics.ts). One road for everything the site tells a Telegram topic: the register the owner wrote (`telegram.topics`), the check that no customer
 * data goes out, the bot's key from «الربط», and a send that says only a status when it fails (the key is part of Telegram's address and never appears in a message or a log).
 * A topic that is not set is never guessed: the answer is the sentence «ناقص: توبيك «…» — ضيفه من الإعدادات ← تيليجرام», and a bell notice (once per topic) tells the owner where to write it.
 */
import { sendTelegram, TelegramError } from "@/adapters/telegram";
import { explainTelegram } from "@/core/telegram-errors";
import { missingConnection } from "@/core/connected";
import { refuseIfPrivate } from "@/core/push-rows";
import { checkBook, mergeBook, normalizeBook, parseTopicsText, resolveTopic, topicName, type PastePatch, type TopicBook } from "@/core/telegram-topics";
import { HttpError } from "./auth";
import { db } from "./db";
import { createNotification } from "./notify";
import { getSetting, setSetting } from "./settings";

/** The bot's key alone — a topic message needs no owner chat (its group comes from the topics register). */
export const telegramTokenFromEnv = (): string | null => process.env.TELEGRAM_BOT_TOKEN?.trim() || null;

export const loadBook = async (): Promise<TopicBook> => normalizeBook(await getSetting("telegram.topics").catch(() => null));

export interface TopicDeps {
  /** the bot's key (default: the one «الربط» holds) */
  token?: string | null;
  fetch?: typeof fetch;
  /** the register (default: the saved one) */
  book?: TopicBook;
}

/** where the message landed: the group, the topic and the id Telegram gave it (a link to it is built from these three, and only from these) */
export interface TopicPlace {
  chatId: string;
  threadId: number;
  messageId: number | null;
}

export type TopicSend = ({ ok: true; topic: string } & Partial<TopicPlace>) | { ok: false; error: string; /** the topic is not set: nothing was sent, and nobody should retry */ missing: boolean; retryable: boolean };

/** Why Telegram did not take it, in words (the cause, then its own sentence and status): never the key. */
const statusWord = (e: unknown): string => {
  if (e instanceof TelegramError) return explainTelegram({ status: e.status, description: e.description, retryAfter: e.retryAfter });
  return e instanceof Error && /answered (\d+)/.test(e.message) ? explainTelegram({ status: Number(e.message.match(/answered (\d+)/)![1]) }) : "تيليجرام ما ردّ";
};

/**
 * Sends `text` to the topic named by `ref` (its key, or the name it carries). Never throws. Nothing leaves when: the topic is not set (the «ناقص» sentence), the bot has no key (the key sentence), or the text
 * carries customer data (refused for good: `retryable` is false).
 */
export async function sendToTopic(ref: string, text: string, deps: TopicDeps = {}): Promise<TopicSend> {
  const book = deps.book ?? (await loadBook());
  const t = resolveTopic(book, ref);
  if (!t.ok) return { ok: false, error: t.missing, missing: true, retryable: false };
  const token = deps.token === undefined ? telegramTokenFromEnv() : deps.token;
  if (!token) return { ok: false, error: missingConnection("telegram"), missing: false, retryable: false };
  const refusal = refuseIfPrivate(text);
  if (refusal) return { ok: false, error: refusal, missing: false, retryable: false };
  try {
    const sent = await sendTelegram({ token, chatId: t.chatId, threadId: t.threadId, ...(deps.fetch ? { fetch: deps.fetch } : {}) }, text);
    return { ok: true, topic: t.name, chatId: t.chatId, threadId: t.threadId, messageId: sent?.messageId ?? null };
  } catch (e) {
    return { ok: false, error: statusWord(e), missing: false, retryable: true };
  }
}

/** A message for the owner's bell, once per topic: «ناقص: توبيك «…» — ضيفه …». Never throws (failing to say it must not fail the work). */
export async function noteMissingTopic(ref: string, why = "", deps: { book?: TopicBook } = {}): Promise<void> {
  try {
    const book = deps.book ?? (await loadBook());
    const name = topicName(book, ref);
    const t = resolveTopic(book, ref);
    await createNotification({
      urgency: "yellow",
      audience: "owner",
      kind: "notify.topic_missing",
      title: (t.ok ? `توبيك «${name}»` : t.missing).slice(0, 200),
      body: why ? why.slice(0, 600) : "لحد ما تكتب رقمه، اللي بدّه يروح عليه ما بيروح لأي مكان تاني.",
      href: "/settings/notifications#telegram",
      source: "topics",
      key: `topic.missing:${ref}`,
    });
  } catch (e) {
    console.error("topic note failed:", e instanceof Error ? e.message : e);
  }
}

/** Sends to a topic and, when it is not set, tells the owner once. The answer is what the caller writes on its run («انبعت لـ«…»» or the sentence). */
export async function sendReport(ref: string, text: string, deps: TopicDeps = {}): Promise<TopicSend> {
  const r = await sendToTopic(ref, text, deps);
  if (!r.ok && r.missing) await noteMissingTopic(ref, "", { book: deps.book });
  return r;
}

/** A refusal the owner can fix (a topic not set, a key missing, customer data): said as it is, never retried. */
export class TopicRefusal extends Error {}

/**
 * A task's result (the «تيليجرام» executor of a step): to the topic the TASK chose. A task that chose none says «ناقص» and sends nothing — it is not guessed from its name and it does not fall to another group.
 * Throws `TopicRefusal` for what the owner must fix, and a plain Error (retried) for Telegram not answering.
 */
export async function sendTaskResult(jobKey: string, text: string, deps: TopicDeps = {}, runRef?: string): Promise<void> {
  const wf = await db.workflow.findUnique({ where: { key: jobKey } });
  if (!wf?.resultTopic) throw new TopicRefusal(`ناقص: توبيك نتيجة «${(wf?.name ?? jobKey).slice(0, 60)}» — اختاره من صفحة المهمة`);
  const r = await sendReport(wf.resultTopic, text, deps);
  if (r.ok) {
    // D238: the run page links to this message (one row for the run's latest message of this kind)
    if (runRef && r.chatId !== undefined) {
      const ref = `s:${jobKey}:${runRef}`;
      const data = { topic: wf.resultTopic, status: "sent", sentAt: new Date(), nextTryAt: null, lastError: null, chatId: r.chatId, threadId: r.threadId ?? null, messageId: r.messageId ?? null };
      await db.topicDelivery.upsert({ where: { ref }, create: { ref, ...data }, update: data }).catch(() => undefined); // deliberate: the message is already sent, and a failed note must not make the step send it again (the page then says «ما انبعتت»)
    }
    return;
  }
  if (r.retryable) throw new Error(r.error);
  throw new TopicRefusal(r.error);
}

// ───────────────────────────── the screen ─────────────────────────────

export interface TopicStatusRow {
  key: string;
  /** the last thing that happened to a message for it: sent · failed · missing … (null = nothing yet) */
  last: { status: string; at: string } | null;
}

export async function lastDeliveries(): Promise<Record<string, { status: string; at: string; error?: string }>> {
  const rows = await db.topicDelivery.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  const out: Record<string, { status: string; at: string; error?: string }> = {};
  // the reason travels with a message that did not go (a sent one has none)
  for (const r of rows) if (!out[r.topic]) out[r.topic] = { status: r.status, at: (r.sentAt ?? r.createdAt).toISOString(), ...(r.lastError && r.status !== "sent" ? { error: r.lastError } : {}) };
  return out;
}

/** Saves the register the screen sent (checked). The first save writes `since`. */
export async function saveBook(input: unknown, userId: string, now = new Date()): Promise<{ book: TopicBook; version: number }> {
  const saved = await loadBook();
  const checked = checkBook(input, saved, now);
  if (!checked.ok) throw new HttpError(400, checked.error);
  const version = await setSetting("telegram.topics", checked.book, userId);
  return { book: checked.book, version };
}

/** «الصق»: lines read, merged over the saved register, and shown before anything is saved. */
export async function previewPaste(text: string): Promise<{ patch: PastePatch; book: TopicBook }> {
  const saved = await loadBook();
  const patch = parseTopicsText(text.slice(0, 8000), saved);
  return { patch, book: mergeBook(saved, patch) };
}
