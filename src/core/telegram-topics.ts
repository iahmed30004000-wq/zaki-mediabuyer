/**
 * THE TELEGRAM TOPICS (T9 · D168) — pure. The owner's Telegram has groups, and a group has topics (a forum): «المشاكل», «تقارير وأداء», «الموافقات»… Every kind of message goes to the topic that carries its name, and
 * nowhere else. WHICH topic a kind goes to is code (this file); WHERE a topic is (the group's number and the topic's number) is the owner's data, written from «الإعدادات ← الإشعارات»: nothing of it is in the code,
 * the tests or the seed. A topic that is not set is never guessed and never replaced by another group: the sentence «ناقص: توبيك «…» — ضيفه من الإعدادات ← تيليجرام» is what the site says.
 *
 * Nothing here reads a database, a clock or the network.
 */
import { checkChatId } from "./chat-ids";

// ───────────────────────────── the topics the site knows by name ─────────────────────────────

export interface TopicGroupDef {
  key: string;
  name: string;
}
export interface TopicDef {
  key: string;
  name: string;
  group: string;
}

export const TOPIC_GROUPS: readonly TopicGroupDef[] = [
  { key: "management", name: "الادارة" },
  { key: "research", name: "أبحاث" },
  { key: "clips", name: "انتاج المقاطع" },
  { key: "sehha", name: "صحة بلس" },
];

/** The topics the owner asked for, by the name they carry in Telegram. The key is what the code says; the name is what the screen and Telegram say. */
export const TOPIC_CATALOG: readonly TopicDef[] = [
  { key: "muse_summaries", name: "ملخصات ميوز", group: "management" },
  { key: "approvals", name: "الموافقات", group: "management" },
  { key: "reports", name: "تقارير وأداء", group: "management" },
  { key: "problems", name: "المشاكل", group: "management" },
  { key: "radar", name: "رادار", group: "management" },
  { key: "market_bulletin", name: "نشرة السوق", group: "management" },
  { key: "influencers", name: "المؤثرين", group: "management" },
  { key: "suppliers", name: "الموردين", group: "management" },
  { key: "insta_trends", name: "ترندات انستا", group: "research" },
  { key: "product_research", name: "بحث المنتجات", group: "research" },
  { key: "china_hunt", name: "صيد الصين", group: "research" },
  { key: "idea_hunt", name: "صيد الأفكار", group: "research" },
  { key: "tiktok", name: "تيك توك", group: "research" },
  { key: "test_video_links", name: "روابط فيديوهات التيست", group: "clips" },
  { key: "clip_bank", name: "بنك المقاطع", group: "clips" },
  { key: "confirm_team", name: "فريق التأكيد", group: "sehha" },
  { key: "girls_requests", name: "طلبات البنات", group: "management" },
  // v7 · step 6 (D257): where the site sends the team's evening message and the supervisor's note (names are the builder's; the owner writes the numbers, and may rename them)
  { key: "team_evening", name: "رسالة المسا للفريق", group: "management" },
  { key: "team_supervisor", name: "ملاحظة المشرفة", group: "management" },
];

/** The topics the code sends to by itself (what each kind of message means). */
export const TOPIC = {
  museSummaries: "muse_summaries",
  approvals: "approvals",
  reports: "reports",
  problems: "problems",
  teamEvening: "team_evening",
  teamSupervisor: "team_supervisor",
} as const;

// ───────────────────────────── the owner's data ─────────────────────────────

export interface ExtraGroup {
  key: string;
  name: string;
}
export interface ExtraTopic {
  key: string;
  name: string;
  group: string;
}

export interface TopicBook {
  /** when the owner first saved the register (ISO): a notice written before it is never sent (no flood of old news the day it is set up) */
  since: string | null;
  /** group key → the group's chat number (a negative whole number) */
  chats: Record<string, string>;
  /** topic key → the topic's number inside its group (a positive whole number) */
  threads: Record<string, number>;
  /** groups the owner added by hand (not in the catalog) */
  groups: ExtraGroup[];
  /** topics the owner added by hand (not in the catalog) */
  topics: ExtraTopic[];
}

export const emptyBook = (): TopicBook => ({ since: null, chats: {}, threads: {}, groups: [], topics: [] });

export const MAX_EXTRA_GROUPS = 12;
export const MAX_EXTRA_TOPICS = 40;
const THREAD_MAX = 2_147_483_647;

/** A name as it is compared: spaces collapsed, no tatweel, no extra marks on the letters that people type both ways. */
export function nameKey(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Whatever was stored, read leniently: a broken value is «nothing set», never a crash. */
export function normalizeBook(raw: unknown): TopicBook {
  const out = emptyBook();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.since === "string" && !Number.isNaN(Date.parse(r.since))) out.since = r.since;
  if (r.chats && typeof r.chats === "object" && !Array.isArray(r.chats))
    for (const [k, v] of Object.entries(r.chats as Record<string, unknown>)) if (typeof v === "string" && checkChatId(v).ok) out.chats[k] = v.trim();
  if (r.threads && typeof r.threads === "object" && !Array.isArray(r.threads))
    for (const [k, v] of Object.entries(r.threads as Record<string, unknown>)) if (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= THREAD_MAX) out.threads[k] = v;
  if (Array.isArray(r.groups))
    for (const g of r.groups) {
      const x = g as Partial<ExtraGroup> | null;
      if (x && typeof x.key === "string" && typeof x.name === "string" && x.key && x.name.trim()) out.groups.push({ key: x.key, name: x.name.trim().slice(0, 40) });
    }
  if (Array.isArray(r.topics))
    for (const t of r.topics) {
      const x = t as Partial<ExtraTopic> | null;
      if (x && typeof x.key === "string" && typeof x.name === "string" && typeof x.group === "string" && x.key && x.name.trim()) out.topics.push({ key: x.key, name: x.name.trim().slice(0, 40), group: x.group });
    }
  return out;
}

export interface GroupRow {
  key: string;
  name: string;
  chatId: string | null;
  custom: boolean;
}
export interface TopicRow {
  key: string;
  name: string;
  group: string;
  groupName: string;
  threadId: number | null;
  /** the group's chat number (null = not written yet) */
  chatId: string | null;
  custom: boolean;
  /** what is still missing to send to it, in words (null = ready) */
  gap: string | null;
}

export function groupRows(book: TopicBook): GroupRow[] {
  return [
    ...TOPIC_GROUPS.map((g) => ({ key: g.key, name: g.name, chatId: book.chats[g.key] ?? null, custom: false })),
    ...book.groups.map((g) => ({ key: g.key, name: g.name, chatId: book.chats[g.key] ?? null, custom: true })),
  ];
}

export function topicRows(book: TopicBook): TopicRow[] {
  const groups = new Map(groupRows(book).map((g) => [g.key, g]));
  const all: { def: TopicDef | ExtraTopic; custom: boolean }[] = [...TOPIC_CATALOG.map((def) => ({ def, custom: false })), ...book.topics.map((def) => ({ def, custom: true }))];
  return all.map(({ def, custom }) => {
    const g = groups.get(def.group);
    const chatId = g?.chatId ?? null;
    const threadId = book.threads[def.key] ?? null;
    const gap = !g ? "الجروب مش موجود" : !chatId && threadId === null ? "رقم الجروب ورقم التوبيك" : !chatId ? "رقم الجروب" : threadId === null ? "رقم التوبيك" : null;
    return { key: def.key, name: def.name, group: def.group, groupName: g?.name ?? "—", threadId, chatId, custom, gap };
  });
}

// ───────────────────────────── finding a topic, and what to say when it is not set ─────────────────────────────

/** «ناقص: توبيك «المشاكل» — ضيفه من الإعدادات ← تيليجرام» — the one sentence the site says when a topic is not set. */
export const missingTopicSentence = (name: string): string => `ناقص: توبيك «${name}» — ضيفه من الإعدادات ← تيليجرام`;

export type TopicResolved = { ok: true; key: string; name: string; chatId: string; threadId: number } | { ok: false; name: string; /** the sentence to say */ missing: string; /** what exactly is not written (for the screen) */ gap: string };

/** A topic by its key or by the name it carries (the way a task's piece says it). Never guesses: a name nobody knows, or a topic without both numbers, is «ناقص». */
export function resolveTopic(book: TopicBook, ref: string): TopicResolved {
  const wanted = nameKey(ref);
  const row = topicRows(book).find((r) => r.key === ref || nameKey(r.name) === wanted);
  if (!row) return { ok: false, name: ref.trim().slice(0, 60), missing: missingTopicSentence(ref.trim().slice(0, 60)), gap: "التوبيك مش مكتوب" };
  if (row.gap || !row.chatId || row.threadId === null) return { ok: false, name: row.name, missing: missingTopicSentence(row.name), gap: row.gap ?? "رقم التوبيك" };
  return { ok: true, key: row.key, name: row.name, chatId: row.chatId, threadId: row.threadId };
}

/** The name a topic key carries («problems» → «المشاكل»); an unknown key is shown as it is. */
export function topicName(book: TopicBook, key: string): string {
  return topicRows(book).find((r) => r.key === key)?.name ?? key;
}

/** Is this a topic the register knows (by key or name)? */
export const knownTopic = (book: TopicBook, ref: string): boolean => topicRows(book).some((r) => r.key === ref || nameKey(r.name) === nameKey(ref));

// ───────────────────────────── saving: the checked book ─────────────────────────────

export type BookChecked = { ok: true; book: TopicBook } | { ok: false; error: string };

/**
 * The register the screen sends, checked: a chat number is a whole number (a group's is negative), a topic number a positive whole number, every name is plain text, and no two topics of a group share a number.
 * `since` is not the screen's to write: it is kept from the saved book, or set to `now` the first time. The error names the line, never repeats a number back.
 */
export function checkBook(input: unknown, saved: TopicBook, now: Date): BookChecked {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "الجدول مش مفهوم" };
  const r = input as Record<string, unknown>;
  const out = emptyBook();
  out.since = saved.since ?? now.toISOString();

  const groups = Array.isArray(r.groups) ? r.groups : [];
  const topics = Array.isArray(r.topics) ? r.topics : [];
  if (groups.length > MAX_EXTRA_GROUPS) return { ok: false, error: `الجروبات الزيادة لحد ${MAX_EXTRA_GROUPS}` };
  if (topics.length > MAX_EXTRA_TOPICS) return { ok: false, error: `التوبيكات الزيادة لحد ${MAX_EXTRA_TOPICS}` };
  const names = new Set<string>([...TOPIC_GROUPS.map((g) => nameKey(g.name))]);
  for (const g of groups) {
    const x = g as Partial<ExtraGroup> | null;
    const name = typeof x?.name === "string" ? x.name.trim() : "";
    const key = typeof x?.key === "string" ? x.key : "";
    if (!name || name.length > 40) return { ok: false, error: "اسم الجروب: من حرف لـ40" };
    if (!/^g\d{1,3}$/.test(key)) return { ok: false, error: "مفتاح الجروب مش صحيح" };
    if (names.has(nameKey(name))) return { ok: false, error: `الجروب «${name}» مكرر` };
    if (/[\u0000-\u001f<>]/.test(name)) return { ok: false, error: `اسم الجروب «${name.slice(0, 20)}» فيه رموز ممنوعة` };
    names.add(nameKey(name));
    if (out.groups.some((y) => y.key === key)) return { ok: false, error: "مفتاح جروب مكرر" };
    out.groups.push({ key, name });
  }
  const groupKeys = new Set([...TOPIC_GROUPS.map((g) => g.key), ...out.groups.map((g) => g.key)]);
  const topicNames = new Set<string>(TOPIC_CATALOG.map((t) => nameKey(t.name)));
  for (const t of topics) {
    const x = t as Partial<ExtraTopic> | null;
    const name = typeof x?.name === "string" ? x.name.trim() : "";
    const key = typeof x?.key === "string" ? x.key : "";
    const group = typeof x?.group === "string" ? x.group : "";
    if (!name || name.length > 40) return { ok: false, error: "اسم التوبيك: من حرف لـ40" };
    if (!/^t\d{1,3}$/.test(key)) return { ok: false, error: "مفتاح التوبيك مش صحيح" };
    if (!groupKeys.has(group)) return { ok: false, error: `التوبيك «${name}»: اختار جروب موجود` };
    if (topicNames.has(nameKey(name))) return { ok: false, error: `التوبيك «${name}» مكرر` };
    if (/[\u0000-\u001f<>]/.test(name)) return { ok: false, error: `اسم التوبيك «${name.slice(0, 20)}» فيه رموز ممنوعة` };
    topicNames.add(nameKey(name));
    if (out.topics.some((y) => y.key === key)) return { ok: false, error: "مفتاح توبيك مكرر" };
    out.topics.push({ key, name, group });
  }
  const topicKeys = new Set([...TOPIC_CATALOG.map((t) => t.key), ...out.topics.map((t) => t.key)]);

  const chats = r.chats && typeof r.chats === "object" && !Array.isArray(r.chats) ? (r.chats as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(chats)) {
    if (!groupKeys.has(k)) return { ok: false, error: "في رقم لجروب مش موجود" };
    if (v === "" || v === null || v === undefined) continue;
    const c = checkChatId(String(v));
    if (!c.ok) return { ok: false, error: `رقم الجروب «${groupName(out, k)}»: ${c.error}` };
    if (!c.id.startsWith("-")) return { ok: false, error: `رقم الجروب «${groupName(out, k)}» لازم يبدأ بإشارة - (الجروب رقمه سالب)` };
    out.chats[k] = c.id;
  }
  const chatOwner = new Map<string, string>();
  for (const [k, id] of Object.entries(out.chats)) {
    const other = chatOwner.get(id);
    if (other) return { ok: false, error: `نفس رقم الجروب مكتوب لـ«${groupName(out, other)}» و«${groupName(out, k)}»` };
    chatOwner.set(id, k);
  }

  const threads = r.threads && typeof r.threads === "object" && !Array.isArray(r.threads) ? (r.threads as Record<string, unknown>) : {};
  for (const [k, v] of Object.entries(threads)) {
    if (!topicKeys.has(k)) return { ok: false, error: "في رقم لتوبيك مش موجود" };
    if (v === "" || v === null || v === undefined) continue;
    const n = typeof v === "number" ? v : /^\d{1,10}$/.test(String(v).trim()) ? Number(String(v).trim()) : NaN;
    if (!Number.isInteger(n) || n <= 0 || n > THREAD_MAX) return { ok: false, error: `رقم التوبيك «${topicNameOf(out, k)}»: رقم صحيح أكبر من صفر` };
    out.threads[k] = n;
  }
  // two topics of one group cannot be the same topic
  const seen = new Map<string, string>();
  for (const row of topicRows(out)) {
    if (row.threadId === null) continue;
    const id = `${row.group}:${row.threadId}`;
    const other = seen.get(id);
    if (other) return { ok: false, error: `رقم التوبيك مكرر بجروب «${row.groupName}»: «${other}» و«${row.name}»` };
    seen.set(id, row.name);
  }
  return { ok: true, book: out };
}

const groupName = (b: TopicBook, key: string): string => groupRows(b).find((g) => g.key === key)?.name ?? key;
const topicNameOf = (b: TopicBook, key: string): string => topicRows(b).find((t) => t.key === key)?.name ?? key;

// ───────────────────────────── pasting the register as lines ─────────────────────────────

export interface PastePatch {
  chats: Record<string, string>;
  threads: Record<string, number>;
  groups: ExtraGroup[];
  topics: ExtraTopic[];
  /** a line or a name that was not understood, in words (never the number) */
  notes: string[];
}

const LINE = /^\s*(.+?)\s*(?:\(\s*(?:chat\s*)?(-?\d+)\s*\))?\s*[:：]\s*(.+?)\s*$/i;

/**
 * Lines like «الادارة (chat -100…): ملخصات ميوز 2144 · الموافقات 1866» or «أبحاث: ترندات انستا 2 · بحث المنتجات 4», one group per line (the chat number in brackets is optional; a group with only a number — «اسم: 1153» — is a group with one topic of its
 * own name). Known groups and topics are matched by name; unknown ones are added as the owner's own. Returns what to merge into the book (`mergeBook`), and notes for what was not understood.
 */
export function parseTopicsText(text: string, book: TopicBook): PastePatch {
  const patch: PastePatch = { chats: {}, threads: {}, groups: [], topics: [], notes: [] };
  const groups = groupRows(book);
  const knownTopics = topicRows(book);
  let g = book.groups.length;
  let t = book.topics.length;
  const nextKey = (prefix: "g" | "t") => {
    for (;;) {
      const n = prefix === "g" ? ++g : ++t;
      const key = `${prefix}${n}`;
      const used = prefix === "g" ? [...book.groups, ...patch.groups].some((x) => x.key === key) : [...book.topics, ...patch.topics].some((x) => x.key === key);
      if (!used) return key;
    }
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = LINE.exec(line);
    if (!m) {
      if (/\d/.test(line)) patch.notes.push(`سطر مش مفهوم: «${line.replace(/-?\d{3,}/g, "…").slice(0, 40)}»`);
      continue;
    }
    const [, gname, chat, rest] = m as unknown as [string, string, string | undefined, string];
    const cleanName = gname.replace(/^[-*•\s]+/, "").trim();
    if (!cleanName || cleanName.length > 40) continue;
    const found = groups.find((x) => nameKey(x.name) === nameKey(cleanName)) ?? patch.groups.map((x) => ({ key: x.key, name: x.name, chatId: null, custom: true })).find((x) => nameKey(x.name) === nameKey(cleanName));
    let grp = found;
    /** a group the owner did not have is only added when the line says something real about it */
    const ensure = (): GroupRow => {
      if (!grp) {
        const extra = { key: nextKey("g"), name: cleanName };
        patch.groups.push(extra);
        grp = { ...extra, chatId: null, custom: true };
      }
      return grp;
    };
    if (chat) {
      const c = checkChatId(chat);
      if (c.ok) patch.chats[ensure().key] = c.id;
      else patch.notes.push(`رقم الجروب «${cleanName}»: ${c.error}`);
    }
    for (const part of rest.split(/[·•|،;]+/).map((x) => x.trim()).filter(Boolean)) {
      const it = /^(.*?)\s*(\d{1,10})$/.exec(part);
      if (!it) {
        patch.notes.push(`«${part.replace(/\d{3,}/g, "…").slice(0, 30)}»: مش مفهوم`);
        continue;
      }
      const tname = (it[1] ?? "").trim() || cleanName;
      if (!/^[\p{L}\p{N}\s\-_&()+]+$/u.test(tname) || tname.length > 40) {
        patch.notes.push(`«${tname.replace(/\d{3,}/g, "…").slice(0, 30)}»: مش اسم توبيك`);
        continue;
      }
      const n = Number(it[2]);
      if (!Number.isInteger(n) || n <= 0) continue;
      const g0 = ensure();
      const known = knownTopics.find((x) => nameKey(x.name) === nameKey(tname) && x.group === g0.key) ?? knownTopics.find((x) => nameKey(x.name) === nameKey(tname));
      const extra = patch.topics.find((x) => nameKey(x.name) === nameKey(tname));
      if (known) patch.threads[known.key] = n;
      else if (extra) patch.threads[extra.key] = n;
      else {
        const key = nextKey("t");
        patch.topics.push({ key, name: tname, group: g0.key });
        patch.threads[key] = n;
      }
    }
  }
  return patch;
}

/** The book with a paste applied over it: what the paste says wins, what it does not say stays. */
export function mergeBook(book: TopicBook, patch: Pick<PastePatch, "chats" | "threads" | "groups" | "topics">): TopicBook {
  return {
    since: book.since,
    chats: { ...book.chats, ...patch.chats },
    threads: { ...book.threads, ...patch.threads },
    groups: [...book.groups, ...patch.groups.filter((g) => !book.groups.some((x) => x.key === g.key))],
    topics: [...book.topics, ...patch.topics.filter((t) => !book.topics.some((x) => x.key === t.key))],
  };
}

// ───────────────────────────── which topic a notice goes to ─────────────────────────────

export interface NoticeFacts {
  audience: string;
  kind: string | null;
  source: string;
  key: string | null;
  urgency: string;
  /** the topic the notice was written for (an agent's own choice, or the task's): wins over everything below */
  topic?: string | null;
}

export type NoticeRoute =
  | { topic: string }
  /** no topic, and why: `personal` (for a person, on his own chat) · `bell` (only news for the bell) · `covered` (told by another message) · `unset_result` (a task's own message and the task has no topic chosen) */
  | { topic: null; why: "personal" | "bell" | "covered" | "unset_result" };

/** The kinds that are a problem: a run that stopped, failed or never reported; stock; a backup or a pull that broke; an agent that went quiet; an alert of the reading. */
const PROBLEM_KIND = /^(run\.(stuck|missed|failed|lost|owner_wait)|stock\.|backup\.|worker\.|sync\.|agent\.|alert\.)/;

/**
 * The topic of a notice. A message to the OWNER goes to the topic that carries its name: a decision → «الموافقات», a problem → «المشاكل», a report or a goal → «تقارير وأداء». A message for another person stays on his own
 * chat. What is only news for the bell (yellow, no kind) stays there. A task's own message (its «نبّهني» piece) goes to the topic the task chose; a task with none says so instead of guessing.
 */
export function topicOfNotice(n: NoticeFacts): NoticeRoute {
  // a message for another person stays on his own chat, whatever topic it names
  if (n.audience !== "owner") return { topic: null, why: "personal" };
  if (n.topic) return { topic: n.topic };
  const kind = n.kind ?? "";
  if (kind.startsWith("notify.")) return { topic: null, why: "bell" };
  if (kind === "approval.new" || kind === "alert.approval") return { topic: TOPIC.approvals };
  // the report itself goes by its own road; the notice that says «جاهز» is only for the bell
  if (kind === "report.morning" || kind === "run.done") return { topic: null, why: "covered" };
  if (PROBLEM_KIND.test(kind)) return { topic: TOPIC.problems };
  const key = n.key ?? "";
  // Muse's own summary: the agent writes its notice with a key that starts «muse:» (the keys of `notify` are the agent's to choose)
  if (key.startsWith("muse:")) return { topic: TOPIC.museSummaries };
  if (n.source === "workflow" && key.startsWith("run:")) return { topic: null, why: "unset_result" };
  if (n.source === "goals" || key.startsWith("summary:") || key.startsWith("metric:")) return { topic: TOPIC.reports };
  if (n.source === "rules" || n.source === "stock" || key.startsWith("stock:")) return { topic: TOPIC.problems };
  return n.urgency === "red" || n.urgency === "orange" ? { topic: TOPIC.problems } : { topic: null, why: "bell" };
}

// ───────────────────────────── the text that goes to a topic ─────────────────────────────

const ICON: Record<string, string> = { red: "🔴", orange: "🟠", yellow: "🟡" };

/** A notice as a message: its title, its reason, and the link to the site. A decision only ever says «افتح الموقع»: the money is approved on the site. */
export function noticeMessage(n: { urgency: string; title: string; body: string | null; href: string | null }, origin: string): string {
  const link = n.href && n.href.startsWith("/") && !n.href.startsWith("//") ? `${origin}${n.href}` : `${origin}/`;
  return `${ICON[n.urgency] ?? "🟡"} ${n.title.trim()}${n.body?.trim() ? `\n${n.body.trim()}` : ""}\n${link}`;
}

/** Several notices for one topic in one message (when more than a few come at once): one line each, and one link to the list. */
export function combinedMessage(items: readonly { urgency: string; title: string }[], origin: string): string {
  const lines = items.slice(0, 15).map((i) => `${ICON[i.urgency] ?? "🟡"} ${i.title.trim()}`);
  const more = items.length > 15 ? `\n… و${items.length - 15} كمان` : "";
  return `${items.length} إشعارات جديدة:\n${lines.join("\n")}${more}\n${origin}/`;
}

/** How many notices for one topic in one pass are told one by one; more than this are one message. */
export const SOLO_LIMIT = 3;
