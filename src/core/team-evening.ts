/**
 * THE TEAM'S EVENING MESSAGE (v7 · step 6, owner decision 7 of 13 Dec, D257) — pure. Sent DIRECTLY at 22:30, with no owner approval; the supervisor is not counted with the girls. Per girl: her numbers and one note;
 * a mistake that happened more than once is marked «مكرر» with how many times it happened for that girl. A separate note goes to the supervisor on how to raise their performance.
 *
 * What stays automatic around the direct send (the coordinator confirmed this reading): every number is computed in code and arrives here as a number or null («—», never zero); staff appear as CODES only (never a name);
 * the text passes the privacy net before it leaves; and a message that names an amount of money or an ad action is NOT sent directly — it is held for a person (`directSendRefusal` below is that hold alone; `isTeamMessage` in src/core/approval-rules.ts only looks at the request's amount field, never at a text).
 * The words of a note come from the model the owner chose (a later step); here a note is only a short text that is checked before it goes.
 */
import { refuseIfPrivate } from "./refuse-private";

export interface PersonFact {
  label: string;
  /** null = the source could not say: «—», never zero */
  value: number | null;
}
export interface RepeatedMistake {
  what: string;
  /** how many times it happened for this person */
  times: number;
}
export interface StaffEvening {
  /** the staff CODE the site gives her («موظفة ٢»), never a name */
  code: string;
  facts: readonly PersonFact[];
  note: string | null;
  mistakes: readonly RepeatedMistake[];
}
export interface TeamEveningReading {
  staff: readonly StaffEvening[];
  /** the note to the supervisor (not part of the girls' message) */
  supervisorNote: string | null;
}

export const MAX_NOTE = 400;
const clip = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE);

/** «مكرر ×3: الغلط» for a mistake that happened twice or more; once is just the mistake. */
export const mistakeText = (m: RepeatedMistake): string => (Math.trunc(m.times) >= 2 ? `مكرر ×${Math.trunc(m.times)}: ${clip(m.what)}` : clip(m.what));

export function staffBlock(s: StaffEvening): string {
  const nums = s.facts.map((f) => `${f.label} ${f.value === null ? "—" : f.value}`).join(" · ");
  const lines = [`${s.code}${nums ? `: ${nums}` : ""}`];
  if (s.note && clip(s.note)) lines.push(clip(s.note));
  for (const m of s.mistakes) if (m.what.trim()) lines.push(mistakeText(m));
  return lines.join("\n");
}

/** The girls' message: one block each, in the order given. Empty when there is nobody to say anything about. */
export function girlsMessage(r: TeamEveningReading, dateAr: string): { text: string; empty: boolean } {
  if (!r.staff.length) return { text: "", empty: true };
  return { text: [`رسالة المسا — ${dateAr}`, ...r.staff.map(staffBlock)].join("\n\n"), empty: false };
}

/** The supervisor's own note: apart from the girls' message and never counted with them. */
export function supervisorMessage(r: TeamEveningReading, dateAr: string): { text: string; empty: boolean } {
  const n = r.supervisorNote ? clip(r.supervisorNote) : "";
  return n ? { text: `ملاحظة المسا للمشرفة — ${dateAr}\n${n}`, empty: false } : { text: "", empty: true };
}

/** The text as the checks read it: Arabic-Indic and Persian digits as plain digits, invisible and direction marks, diacritics and tatweel gone, runs of spaces one. */
export function plain(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/\s+/g, " ");
}

// a number with a money unit on either side: «40$», «$ 40», «50 JD», «USD 40», «دينار 50», «12 دنانير», «3 ألف»
const UNIT = "(?:\\$|€|£|دولار(?:ات)?|دينار|دنانير|ليرة|ليرات|ل\\.\\s?س|د\\.\\s?[أا]|ألف|الف|JOD|JD|USD|EUR|SYP|SAR|AED)";
const END = "(?![\\u0600-\\u06FFA-Za-z])";
const AMOUNT = new RegExp(`\\d[\\d.,٫]*\\s*${UNIT}${END}|${UNIT}\\s*\\d`, "i");
// a currency word with no digit near it is a spelled-out amount («ألف دينار», «خمسين دولار»): rarely needed in a girls' note, so it is held too
const CURRENCY_WORD = new RegExp(`(?:دينار|دنانير|دولار|\\bJOD\\b|\\bJD\\b|\\bUSD\\b|\\$|€|£)`, "i");
const AD_VERB = "(?:زيّ?د|زياد[ةه]|كبّ?ر|وقّ?ف|أوقف|اوقف|إيقاف|ايقاف|اطفي|أطفي|طفّ?ي|خفّ?ض|تخفيض|شغّ?ل|فعّ?ل|بدّ?ل|غيّ?ر|عدّ?ل|ضيف|زود)";
const AD_NOUN = "(?:إعلان(?:ات)?|اعلان(?:ات)?|حمل[ةت]|حملات|ميزاني[ةه]|صرف|سعر|ادست|أدست|ad\\s?set)";
const AD_ACTION = new RegExp(`(?:^|[^\\u0600-\\u06FFa-z])[نيتأب]?${AD_VERB}(?:ي|وا|ن|ها)?(?:\\s+\\S{1,6}){0,2}?\\s*(?:ال|هال|هاد[يا]?|من)?\\s*${AD_NOUN}`, "i");

/** A staff code as the site gives it: «موظفة ٢» — a word and a number, never a name. */
export const STAFF_CODE = /^موظفة [0-9٠-٩]{1,3}$/;
/** What a fact may be called: the site's own labels (a label from outside could carry money). */
export const FACT_LABELS: readonly string[] = ["ردود", "أول رد", "طلبات", "مؤكد", "محادثات", "منتظرين"];
/** The longest message sent as one piece: a longer one is held rather than split (a retry would repeat the first part). */
export const MAX_MESSAGE = 3800;

/**
 * Why this text may NOT go out directly (a sentence), or null when it may: a code that is not a code, a label that is not the site's, customer data (the privacy net), an amount of money, an ad action, or a text too long
 * for one piece. A refused text is not sent; the run says why and a person decides.
 */
export function directSendRefusal(text: string, r?: TeamEveningReading): string | null {
  if (r) {
    for (const s of r.staff) {
      if (!STAFF_CODE.test(s.code)) return "فيه موظفة مش مكتوبة بكودها — ما بتنبعت مباشرة";
      if (s.facts.some((f) => !FACT_LABELS.includes(f.label))) return "فيه رقم عنوانو مش من عناوين الموقع — ما بينبعت مباشرة";
    }
  }
  const t = plain(text);
  const priv = refuseIfPrivate(text) ?? refuseIfPrivate(t);
  if (priv) return priv;
  if (AMOUNT.test(t) || CURRENCY_WORD.test(t)) return "الرسالة بتذكر مبلغ — بتحتاج موافقة، ما بتنبعت مباشرة";
  if (AD_ACTION.test(t)) return "الرسالة بتذكر إجراء على الإعلانات — بتحتاج موافقة، ما بتنبعت مباشرة";
  if (text.length > MAX_MESSAGE) return "الرسالة طويلة (أكتر من قطعة وحدة) — ما بتنبعت مباشرة";
  return null;
}
