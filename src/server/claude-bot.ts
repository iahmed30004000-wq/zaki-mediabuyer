/**
 * «بوت Claude» (D237; the rules are src/core/tg-claude.ts). The one bot Claude reads and sends Telegram through — apart from the site's notify bot, which is untouched. Its key is typed on the
 * settings page, sealed here (never returned: only its last four), and its webhook is set from that page (the secret is made here, sealed too). The webhook keeps chats and topics it has SEEN (a
 * bot cannot list its groups) and, for a topic the owner has switched on, its messages for 30 days. Nothing is read by Claude from a topic that is switched off, and nothing leaves unmasked.
 */
import { randomBytes } from "node:crypto";
import { getMe, registerWebhook, sendTelegram, TelegramError } from "@/adapters/telegram";
import { explainTelegram } from "@/core/telegram-errors";
import { refuseIfPrivate } from "@/core/refuse-private";
import { maskPrivate } from "@/gateway/privacy";
import { BOT_ID, KEEP_DAYS, READ_DEFAULT, READ_MAX, findTopic, notReadableWhy, readUpdate, topicId, visibleText, withMention, type TopicOption } from "@/core/tg-claude";
import { topicRows } from "@/core/telegram-topics";
import { audit } from "./audit";
import { HttpError } from "./auth";
import { db } from "./db";
import { appOrigin } from "./env";
import { MASTER_KEY_MISSING, masterKeyConfigured, openSecret, sealSecret } from "./secrets";
import { safeEqual } from "./crypto";
import { loadBook } from "./topics";

const TOKEN_NAME = "telegram.claude.token";
const SECRET_NAME = "telegram.claude.webhook";
/** the shape of a bot's key from BotFather: `123456789:AA…` */
const TOKEN_SHAPE = /^\d{6,12}:[A-Za-z0-9_-]{30,60}$/;
export const HOOK_PATH = "/api/telegram/webhook/claude";
export const HOOK_UPDATES = ["message", "my_chat_member"] as const;

const why = (e: unknown): string => {
  if (e instanceof TelegramError) return explainTelegram({ status: e.status, description: e.description, retryAfter: e.retryAfter });
  return "تيليجرام ما ردّ";
};

async function row() {
  return db.telegramBot.findUnique({ where: { id: BOT_ID } });
}

/** The bot's key, opened — only inside this file and the routes of the bot; never returned to a screen or a tool. */
async function token(): Promise<string | null> {
  const r = await row();
  return r?.tokenEnc ? openSecret(TOKEN_NAME, r.tokenEnc) : null;
}

export interface BotView {
  configured: boolean;
  last4: string | null;
  username: string | null;
  name: string | null;
  linked: boolean;
  linkedAt: string | null;
  hookUrl: string;
  masterKey: boolean;
}

export async function botView(): Promise<BotView> {
  const r = await row();
  return {
    configured: !!r?.tokenEnc,
    last4: r?.tokenLast4 ?? null,
    username: r?.botUsername ?? null,
    name: r?.botName ?? null,
    linked: !!r?.webhookSetAt,
    linkedAt: r?.webhookSetAt?.toISOString() ?? null,
    hookUrl: `${appOrigin()}${HOOK_PATH}`,
    masterKey: masterKeyConfigured(),
  };
}

/** Saves the bot's key (sealed). A new key forgets the old bot's name and its webhook (the owner presses «اربط» again). */
export async function saveToken(raw: unknown, userId: string): Promise<void> {
  const t = typeof raw === "string" ? raw.trim() : "";
  if (!TOKEN_SHAPE.test(t)) throw new HttpError(400, "مفتاح البوت شكله مش صحيح — بيشبه 123456789:AA… (من BotFather)");
  if (!masterKeyConfigured()) throw new HttpError(409, MASTER_KEY_MISSING);
  const data = { tokenEnc: sealSecret(TOKEN_NAME, t), tokenLast4: t.slice(-4), botUsername: null, botName: null, webhookSecretEnc: null, webhookSetAt: null, updatedBy: userId };
  await db.telegramBot.upsert({ where: { id: BOT_ID }, create: { id: BOT_ID, ...data }, update: data });
  await audit({ type: "user", id: userId }, "telegram.claude_token", { type: "telegram", id: BOT_ID }, { after: { sealed: true } });
}

/** «شيل البوت»: Telegram stops sending (best effort), the key and the secret go, and what was kept from the groups goes with them. */
export async function clearBot(userId: string): Promise<void> {
  const t = await token();
  if (t) await registerWebhook({ token: t }, "", "x").catch(() => undefined);
  await db.telegramBot.deleteMany({ where: { id: BOT_ID } });
  await db.telegramMessage.deleteMany({});
  await audit({ type: "user", id: userId }, "telegram.claude_clear", { type: "telegram", id: BOT_ID });
}

/** «جرّب»: asks Telegram who the bot is, and keeps its name for the screen. */
export async function testBot(): Promise<{ ok: true; username: string | null; name: string | null } | { ok: false; error: string }> {
  const t = await token();
  if (!t) return { ok: false, error: "اكتب مفتاح البوت أول" };
  try {
    const me = await getMe({ token: t });
    await db.telegramBot.update({ where: { id: BOT_ID }, data: { botUsername: me.username, botName: me.name } });
    return { ok: true, ...me };
  } catch (e) {
    return { ok: false, error: why(e) };
  }
}

/** «اربط»: tells Telegram to send this bot's updates to the site (the secret is made here and sealed). */
export async function linkBot(userId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await token();
  if (!t) return { ok: false, error: "اكتب مفتاح البوت أول" };
  const url = `${appOrigin()}${HOOK_PATH}`;
  if (!url.startsWith("https://")) return { ok: false, error: "تيليجرام بيقبل https بس — اضبط عنوان الموقع (https) بإعدادات النشر" };
  const secret = randomBytes(32).toString("hex");
  try {
    await registerWebhook({ token: t }, url, secret, HOOK_UPDATES);
  } catch (e) {
    return { ok: false, error: why(e) };
  }
  await db.telegramBot.update({ where: { id: BOT_ID }, data: { webhookSecretEnc: sealSecret(SECRET_NAME, secret), webhookSetAt: new Date(), updatedBy: userId } });
  await audit({ type: "user", id: userId }, "telegram.claude_link", { type: "telegram", id: BOT_ID }, { after: { url } });
  return { ok: true };
}

/** Is this the secret Telegram was given for this bot? */
export async function hookSecretOk(given: string): Promise<boolean> {
  const r = await row();
  const secret = r?.webhookSecretEnc ? openSecret(SECRET_NAME, r.webhookSecretEnc) : null;
  return !!secret && !!given && safeEqual(given, secret);
}

/** One update from Telegram: remember the group and topic (their names and ids only), and keep the message only when the topic's switch is ON. Never throws into the webhook. */
export async function ingest(update: unknown, now = new Date()): Promise<void> {
  const s = readUpdate(update);
  if (!s) return;
  const { chat } = s;
  await db.telegramChat.upsert({
    where: { chatId: chat.id },
    create: { chatId: chat.id, title: chat.title, kind: chat.kind, isForum: chat.isForum, botStatus: s.botStatus, seenAt: now },
    update: { title: chat.title, kind: chat.kind, isForum: chat.isForum, ...(s.botStatus ? { botStatus: s.botStatus } : {}), seenAt: now },
  });
  if (s.topicName) {
    await db.telegramTopic.upsert({
      where: { chatId_threadId: { chatId: chat.id, threadId: s.topicName.threadId } },
      create: { chatId: chat.id, threadId: s.topicName.threadId, name: s.topicName.name, seenAt: now },
      update: { name: s.topicName.name, seenAt: now },
    });
  }
  const m = s.message;
  if (!m) return;
  const topic = await db.telegramTopic.upsert({
    where: { chatId_threadId: { chatId: chat.id, threadId: m.threadId } },
    create: { chatId: chat.id, threadId: m.threadId, seenAt: now },
    update: { seenAt: now },
  });
  // OFF = the body of the message is not kept at all
  if (!topic.readOn) return;
  await db.telegramMessage.createMany({
    data: [{ chatId: chat.id, threadId: m.threadId, messageId: m.messageId, fromName: m.fromName, fromBot: m.fromBot, kind: m.kind, text: m.text ? maskPrivate(m.text).slice(0, 8000) : null, replyTo: m.replyTo, sentAt: m.sentAt }],
    skipDuplicates: true,
  });
  await db.telegramMessage.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });
}

/** Every topic the bot has seen, with the name the owner knows it by (his register's name for the same group and topic first). */
export async function topicOptions(): Promise<TopicOption[]> {
  const [chats, topics, book] = await Promise.all([db.telegramChat.findMany(), db.telegramTopic.findMany(), loadBook().catch(() => null)]);
  const title = new Map(chats.map((c) => [c.chatId, c.title ?? c.chatId]));
  const left = new Set(chats.filter((c) => c.botStatus === "left" || c.botStatus === "kicked").map((c) => c.chatId));
  const own = new Map<string, string>();
  for (const r of book ? topicRows(book) : []) if (r.chatId && r.threadId !== null) own.set(`${r.chatId}:${r.threadId}`, r.name);
  return topics
    .filter((t) => !left.has(t.chatId))
    .map((t) => ({
      chatId: t.chatId,
      threadId: t.threadId,
      name: own.get(`${t.chatId}:${t.threadId}`) ?? t.name ?? (t.threadId === 0 ? "الرئيسي" : `توبيك ${t.threadId}`),
      group: title.get(t.chatId) ?? t.chatId,
      readOn: t.readOn,
    }))
    .sort((a, b) => a.group.localeCompare(b.group, "ar") || a.threadId - b.threadId);
}

/** The owner's switch for reading one topic. */
export async function setRead(chatId: string, threadId: number, on: boolean, userId: string): Promise<void> {
  const done = await db.telegramTopic.updateMany({ where: { chatId, threadId }, data: { readOn: on, readOnAt: on ? new Date() : null, readOnBy: on ? userId : null } });
  if (!done.count) throw new HttpError(404, "ما شفنا هالتوبيك — لازم يكتب فيه حدا والبوت بالجروب");
  // switching OFF forgets what was kept from it
  if (!on) await db.telegramMessage.deleteMany({ where: { chatId, threadId } });
  await audit({ type: "user", id: userId }, "telegram.read_switch", { type: "telegram_topic", id: topicId(chatId, threadId) }, { after: { on } });
}

export type ToolAnswer = { ok: true; text: string; data: Record<string, unknown> } | { ok: false; text: string };

const unready = async (): Promise<string | null> => {
  const r = await row();
  if (!r?.tokenEnc) return "بوت Claude مش مربوط — المالك بيحط مفتاحه من الإعدادات ← متقدّم ← تيليجرام";
  if (!r.webhookSetAt) return "بوت Claude لسا ما انربط بالموقع (زر «اربط» بنفس الصفحة)";
  return null;
};

/** tg_topics */
export async function toolTopics(): Promise<ToolAnswer> {
  const bad = await unready();
  if (bad) return { ok: false, text: bad };
  const topics = await topicOptions();
  const list = topics.map((t) => ({ id: topicId(t.chatId, t.threadId), name: t.name, group: t.group, read: t.readOn }));
  return { ok: true, text: list.length ? `${list.length} توبيك — القراءة مفعّلة على ${list.filter((t) => t.read).length}` : "البوت لسا ما شاف ولا جروب — ضيفه للجروب (أدمن) وخلّي حدا يكتب فيه", data: { topics: list } };
}

/** tg_read */
export async function toolRead(a: { topic: string; since?: string | undefined; limit?: number | undefined }): Promise<ToolAnswer> {
  const bad = await unready();
  if (bad) return { ok: false, text: bad };
  const f = findTopic(await topicOptions(), a.topic);
  if (!f.ok) return { ok: false, text: f.why };
  const off = notReadableWhy(f.topic);
  if (off) return { ok: false, text: off };
  const since = a.since ? new Date(a.since) : null;
  if (since && Number.isNaN(since.getTime())) return { ok: false, text: "since: وقت ISO مثل 2026-12-11T09:00:00Z" };
  const limit = Math.min(READ_MAX, Math.max(1, Math.floor(a.limit ?? READ_DEFAULT)));
  const rows = await db.telegramMessage.findMany({ where: { chatId: f.topic.chatId, threadId: f.topic.threadId, ...(since ? { sentAt: { gt: since } } : {}) }, orderBy: { sentAt: "desc" }, take: limit });
  const messages = rows.reverse().map((r) => ({ id: r.messageId, from: r.fromName, bot: r.fromBot, time: r.sentAt.toISOString(), text: visibleText(r.kind, r.text), reply_to: r.replyTo }));
  return { ok: true, text: `${messages.length} رسالة من «${f.topic.name}» (بس اللي وصلت بعد ما فعّل المالك القراءة)`, data: { topic: f.topic.name, messages } };
}

/** tg_send */
export async function toolSend(a: { topic: string; text: string; reply_to?: number | undefined; mention?: string | undefined }, actorId: string): Promise<ToolAnswer> {
  const bad = await unready();
  if (bad) return { ok: false, text: bad };
  const t = await token();
  if (!t) return { ok: false, text: "بوت Claude مش مربوط" };
  const f = findTopic(await topicOptions(), a.topic);
  if (!f.ok) return { ok: false, text: f.why };
  const refusal = refuseIfPrivate(a.text, a.mention);
  if (refusal) return { ok: false, text: refusal };
  const m = withMention(a.text, a.mention);
  if (!m.ok) return { ok: false, text: m.error };
  try {
    await sendTelegram({ token: t, chatId: f.topic.chatId, ...(f.topic.threadId > 0 ? { threadId: f.topic.threadId } : {}), ...(a.reply_to !== undefined ? { replyTo: a.reply_to } : {}) }, m.text);
  } catch (e) {
    return { ok: false, text: `ما انبعتت: ${why(e)}` };
  }
  await audit({ type: "agent", id: actorId.slice(0, 60) }, "telegram.claude_send", { type: "telegram_topic", id: topicId(f.topic.chatId, f.topic.threadId) }, { after: { chars: m.text.length, reply: a.reply_to !== undefined, mention: !!a.mention } });
  return { ok: true, text: `انبعتت لـ«${f.topic.name}»`, data: { topic: f.topic.name } };
}
