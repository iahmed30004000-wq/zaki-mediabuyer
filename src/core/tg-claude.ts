/**
 * «بوت Claude» على تيليجرام (D237) — pure. Claude reads and sends Telegram through ONE dedicated bot (apart from the site's notify bot). What the owner has not switched on is not read:
 * the bodies of a topic's messages are not even kept until its switch is turned on, and what leaves the server is masked (phones, e-mails, keys). This file holds the rules; the database,
 * the network and the clock are src/server/claude-bot.ts.
 */
import { maskPrivate } from "@/gateway/privacy";

export const BOT_ID = "claude";
/** how long the messages of a switched-on topic are kept */
export const KEEP_DAYS = 30;
export const READ_MAX = 50;
export const READ_DEFAULT = 20;
export const TEXT_MAX = 4000;

export interface Seen {
  chat: { id: string; title: string | null; kind: string; isForum: boolean };
  /** my_chat_member: what the bot is in this chat now (member · administrator · left · kicked …) */
  botStatus: string | null;
  message: SeenMessage | null;
  /** a topic's name from a «topic created / renamed» service message */
  topicName: { threadId: number; name: string } | null;
}
export interface SeenMessage {
  threadId: number;
  messageId: number;
  fromName: string | null;
  fromBot: boolean;
  kind: "text" | "voice" | "photo" | "video" | "file" | "sticker" | "other";
  text: string | null;
  replyTo: number | null;
  sentAt: Date;
}

const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** One Telegram update, read leniently into what the site keeps. null = nothing for us (a private chat, a channel, an update type we did not ask for). */
export function readUpdate(update: unknown): Seen | null {
  const u = obj(update);
  if (!u) return null;
  const m = obj(u.message);
  const mcm = obj(u.my_chat_member);
  const src = m ?? mcm;
  const chat = obj(src?.chat);
  const id = chat && (typeof chat.id === "number" || typeof chat.id === "string") ? String(chat.id) : null;
  const kind = str(chat?.type, 20);
  // only groups: what a person writes to the bot privately is not this feature's to keep
  if (!chat || !id || (kind !== "group" && kind !== "supergroup")) return null;
  const seen: Seen = { chat: { id, title: str(chat.title, 120), kind, isForum: chat.is_forum === true }, botStatus: null, message: null, topicName: null };
  if (mcm) {
    seen.botStatus = str(obj(mcm.new_chat_member)?.status, 30);
    return seen;
  }
  if (!m) return null;
  const messageId = int(m.message_id);
  const date = int(m.date);
  if (messageId === null || date === null) return null;
  // a thread id is a topic only in a forum, on a message sent to a topic: in an ordinary group a reply carries one too
  const threadId = chat.is_forum === true && m.is_topic_message === true ? (int(m.message_thread_id) ?? 0) : 0;
  const created = obj(m.forum_topic_created);
  const edited = obj(m.forum_topic_edited);
  const tn = str(created?.name, 80) ?? str(edited?.name, 80);
  if (tn && threadId > 0) seen.topicName = { threadId, name: tn };
  else if (created && tn) seen.topicName = { threadId: messageId, name: tn };
  if (created || edited || m.new_chat_members || m.left_chat_member || m.pinned_message || m.forum_topic_closed || m.forum_topic_reopened) return seen; // a service message: not text
  const from = obj(m.from);
  const senderChat = obj(m.sender_chat);
  const person = [str(from?.first_name, 60), str(from?.last_name, 60)].filter(Boolean).join(" ") || str(from?.username, 60) || str(senderChat?.title, 60);
  const text = str(m.text, 8000) ?? str(m.caption, 8000);
  const media: SeenMessage["kind"] = m.voice || m.audio || m.video_note ? "voice" : m.photo ? "photo" : m.video ? "video" : m.document ? "file" : m.sticker ? "sticker" : text ? "text" : "other";
  const reply = int(obj(m.reply_to_message)?.message_id);
  seen.message = {
    threadId,
    messageId,
    fromName: person,
    fromBot: from?.is_bot === true,
    kind: media,
    text,
    // a reply to the topic's own opening message is just «in the topic»
    replyTo: reply !== null && reply !== threadId ? reply : null,
    sentAt: new Date(date * 1000),
  };
  return seen;
}

const KIND_WORD: Record<SeenMessage["kind"], string> = { text: "", voice: "رسالة صوتية", photo: "صورة", video: "فيديو", file: "ملف", sticker: "ستيكر", other: "مرفق" };

/** The text Claude sees for a stored message: phones, e-mails and keys masked; a voice message is only «رسالة صوتية» (no transcription); a picture or file shows its caption after its kind. */
export function visibleText(kind: string, text: string | null): string {
  const word = KIND_WORD[kind as SeenMessage["kind"]] ?? "مرفق";
  const body = text ? maskPrivate(text).slice(0, TEXT_MAX) : "";
  if (!word) return body;
  return body ? `[${word}] ${body}` : `[${word}]`;
}

export interface TopicOption {
  chatId: string;
  threadId: number;
  /** what the owner calls it: his register's name for this topic, else the name Telegram gave it, else «توبيك <number>» */
  name: string;
  group: string;
  /** the owner approved the group for the bot (a group nobody approved is not shown to Claude at all) */
  approved: boolean;
  readOn: boolean;
}

/** A group the bot has seen, for the owner's page (the bot cannot list its groups: only those it saw an update from). */
export interface GroupOption {
  chatId: string;
  title: string;
  approved: boolean;
}

/** The id Claude uses for a topic: `<chat>:<thread>` (thread 0 = the group's general topic). */
export const topicId = (chatId: string, threadId: number): string => `${chatId}:${threadId}`;

const norm = (s: string) => s.normalize("NFKC").replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();

/** A topic by its id or by its name. A name two topics share is not guessed: the answer says so. */
export function findTopic(topics: readonly TopicOption[], ref: string): { ok: true; topic: TopicOption } | { ok: false; why: string } {
  const r = ref.trim();
  const byId = topics.find((t) => topicId(t.chatId, t.threadId) === r);
  if (byId) return { ok: true, topic: byId };
  const hits = topics.filter((t) => norm(t.name) === norm(r));
  if (hits.length === 1) return { ok: true, topic: hits[0]! };
  if (hits.length > 1) return { ok: false, why: `في أكثر من توبيك اسمه «${r.slice(0, 40)}» (${hits.map((t) => `${t.group}: ${topicId(t.chatId, t.threadId)}`).join(" · ")}) — استعمل الـid` };
  return { ok: false, why: `ما لقيت توبيك «${r.slice(0, 40)}» — شوف tg_topics` };
}

/** Why a topic is not read (null = it may be read). The answer is a sentence, never the messages. */
export const notReadableWhy = (t: Pick<TopicOption, "name" | "readOn">): string | null =>
  t.readOn ? null : `التوبيك «${t.name}» مش مفعّل للقراءة — المالك بيفعّله من الإعدادات ← متقدّم ← تيليجرام (الزر الجنبه)`;

/**
 * The text to send with its mention: the mention is on its OWN last line (owner rule). `@name` only (a Telegram username: letters, digits, underscore, 5–32); a text that already ends with that
 * mention on its own line is not doubled. Returns an error sentence for a mention that is not a username.
 */
export function withMention(text: string, mention: string | undefined): { ok: true; text: string } | { ok: false; error: string } {
  const body = text.replace(/\s+$/, "");
  if (!mention) return { ok: true, text: body };
  const m = mention.trim().replace(/^@/, "");
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(m)) return { ok: false, error: "mention: اسم مستخدم تيليجرام (حروف إنجليزية وأرقام وشرطة سفلية، 5 لـ32) — مثلاً @abdullah_zaki" };
  const lines = body.split("\n");
  const last = lines[lines.length - 1]!.trim();
  const rest = last.toLowerCase() === `@${m}`.toLowerCase() ? lines.slice(0, -1).join("\n").replace(/\s+$/, "") : body;
  return { ok: true, text: rest ? `${rest}\n@${m}` : `@${m}` };
}
