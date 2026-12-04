/**
 * WHY A TELEGRAM MESSAGE DID NOT GO (pure). Telegram's own sentence (`description` of a failed call, e.g. «Bad Request: message thread not found») is the real reason; the site used to keep only the status («تيليجرام ردّ 400»),
 * so five topics said «ما وصلت» and nobody could tell a wrong number from a bot that was kicked. Here the sentence is read into a plain Arabic cause plus what to do, and the original words are kept in brackets for whoever checks.
 * Nothing here ever carries the bot's key: the description is scrubbed of anything that looks like it before it is stored or shown.
 */

/** What a failed call told us: the HTTP status (0 = it never reached Telegram), Telegram's description, and how long it asked us to wait (429). */
export interface TelegramFailure {
  status: number;
  description?: string | undefined;
  retryAfter?: number | undefined;
}

/** Telegram's description with the key (`123456:ABC…`) and long runs cut out, short enough for a screen. */
export function scrubDescription(text: string, secrets: readonly string[] = []): string {
  let out = text;
  for (const s of secrets) if (s.length >= 6) out = out.split(s).join("…");
  return out.replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, "…").replace(/[A-Za-z0-9_\-:]{40,}/g, "…").replace(/\s+/g, " ").trim().slice(0, 120);
}

/** The cause in words the owner reads, and what to do about it. */
export function telegramCause(f: TelegramFailure): { cause: string; fix: string | null } {
  const d = (f.description ?? "").toLowerCase();
  if (f.status === 0) return { cause: "السيرفر ما قدر يوصل لتيليجرام (الشبكة)", fix: "غالباً مؤقت — بنعيد المحاولة. إذا طوّل، الشبكة من السيرفر لتيليجرام مقطوعة." };
  if (f.status === 401 || d.includes("unauthorized")) return { cause: "مفتاح البوت غلط أو انلغى", fix: "حطّ مفتاح البوت من جديد من «الإعدادات ← الربط ← تيليجرام»." };
  if (f.status === 429 || d.includes("too many requests")) return { cause: `تيليجرام طلب نستنى${f.retryAfter ? ` ${f.retryAfter} ثانية` : ""} (رسائل كتير بسرعة)`, fix: null };
  if (d.includes("message thread not found")) return { cause: "رقم التوبيك غلط، أو التوبيك انحذف", fix: "صحّح «رقم التوبيك» لهالتوبيك." };
  if (d.includes("topic_closed") || d.includes("topic closed")) return { cause: "التوبيك مسكّر", fix: "افتح التوبيك بتيليجرام، أو اختار توبيك تاني." };
  if (d.includes("chat not found")) return { cause: "رقم الجروب غلط، أو البوت مش عضو بالجروب", fix: "تأكد من «رقم الجروب» (بيبدأ بـ -100) وإنه البوت مضاف للجروب." };
  if (d.includes("bot was kicked") || d.includes("bot is not a member") || d.includes("bot was blocked") || d.includes("group chat was deleted") || d.includes("chat was upgraded")) return { cause: "البوت انطرد من الجروب أو انحذف الجروب", fix: "ضيف البوت للجروب كمشرف، أو صحّح رقم الجروب إذا تغيّر." };
  if (d.includes("not enough rights") || d.includes("have no rights") || d.includes("need administrator rights") || d.includes("can't write") || d.includes("forbidden")) return { cause: "البوت ما عنده صلاحية يكتب بالجروب أو التوبيك", fix: "خلّي البوت مشرف بالجروب وأعطيه صلاحية إرسال الرسائل (وإدارة المواضيع)." };
  if (d.includes("message is too long")) return { cause: "الرسالة طويلة", fix: null };
  if (f.status >= 500) return { cause: "تيليجرام نفسه وقتها معلّق", fix: "مؤقت — بنعيد." };
  if (f.status === 400) return { cause: "تيليجرام رفض الطلب", fix: "راجع رقم الجروب ورقم التوبيك." };
  return { cause: `تيليجرام ردّ ${f.status}`, fix: null };
}

/** One sentence for the screen and the log: the cause, then Telegram's own words and status in brackets. */
export function explainTelegram(f: TelegramFailure): string {
  const { cause } = telegramCause(f);
  // the generic fallback already says the status: nothing to add in brackets
  if (f.status > 0 && !f.description && cause === `تيليجرام ردّ ${f.status}`) return cause;
  const raw = f.status === 0 ? (f.description ?? "").slice(0, 80) : `${f.status}${f.description ? `: ${f.description}` : ""}`;
  return raw ? `${cause} (${raw})` : cause;
}
