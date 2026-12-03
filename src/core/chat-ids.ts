/**
 * TELEGRAM CHAT NUMBERS THE OWNER WRITES ON THE «الربط» SCREEN (T6 · D152), pure. A chat number is a whole number (a group's is negative). They are the chats the bot may TALK WITH
 * besides the owner's (`TELEGRAM_ALLOWED_CHAT_IDS`) — they may only send «اوقف» and the like; anything that spends is still refused (D136). (Hermes' own chat is a different key, `TELEGRAM_HERMES_CHAT_ID`, on Hermes' card — D158.)
 * (T9 · D168 changed this: a notice that has a Telegram topic goes to the topic, never to the owner's own chat; `TELEGRAM_OWNER_CHAT_ID` stays for «اوقف»-style talk and the notices that have no topic.)
 */
export const MAX_ALLOWED_CHATS = 20;
const ID = /^-?\d{5,20}$/;

export type ChatChecked = { ok: true; id: string } | { ok: false; error: string };

export function checkChatId(raw: string): ChatChecked {
  const v = raw.trim();
  if (!v) return { ok: false, error: "سطر فاضي" };
  if (/^@/.test(v)) return { ok: false, error: "اكتب رقم المحادثة (أرقام) مش اسم المستخدم" };
  if (!ID.test(v)) return { ok: false, error: "رقم المحادثة أرقام بس (والمجموعة بتبدأ بإشارة -)" };
  return { ok: true, id: v };
}

export type ChatListChecked = { ok: true; ids: string[] } | { ok: false; error: string };

/** The list: lines (or commas, or spaces), each checked, duplicates dropped, at most `MAX_ALLOWED_CHATS`. Empty is refused («امسح» removes it). The error names the line, never the text. */
export function checkChatList(raw: string): ChatListChecked {
  const lines = raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return { ok: false, error: "اكتب رقم محادثة واحد على الأقل (أو اضغط «امسح»)" };
  const ids: string[] = [];
  for (const l of lines) {
    for (const part of l.split(/\s+/).filter(Boolean)) {
      const r = checkChatId(part);
      if (!r.ok) return { ok: false, error: `السطر ${lines.indexOf(l) + 1}: ${r.error}` };
      if (!ids.includes(r.id)) ids.push(r.id);
    }
  }
  if (ids.length > MAX_ALLOWED_CHATS) return { ok: false, error: `القائمة طويلة — الحد الأعلى ${MAX_ALLOWED_CHATS}` };
  return { ok: true, ids };
}
