/**
 * THE TEAM'S EVENING MESSAGE (v7 · step 6, owner decision 7 of 13 Dec, D257) — pure. Sent DIRECTLY at 22:30, with no owner approval; the supervisor is not counted with the girls. Per girl: her numbers and one note;
 * a mistake that happened more than once is marked «مكرر» with how many times it happened for that girl. A separate note goes to the supervisor on how to raise their performance.
 *
 * What stays automatic around the direct send (the coordinator confirmed this reading): every number is computed in code and arrives here as a number or null («—», never zero); staff appear as CODES only (never a name);
 * the text passes the privacy net before it leaves; and a message that names an amount of money or an ad action is NOT sent directly — it waits for a person, as `isTeamMessage` already holds (src/core/approval-rules.ts).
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
export const mistakeText = (m: RepeatedMistake): string => (m.times >= 2 ? `مكرر ×${m.times}: ${clip(m.what)}` : clip(m.what));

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

const AMOUNT = /(\d[\d.,٠-٩٫]*\s*(\$|دولار|دينار|JOD|USD|د\.أ))|((\$|دولار|دينار)\s*\d)/i;
const AD_ACTION = /(زيّد|زيد|كبّر|كبر|وقّف|وقف|أوقف|اوقف|خفّض|خفض|شغّل|شغل|فعّل)\s*(ال)?(إعلان|اعلان|حملة|ميزانية|صرف)/;

/**
 * Why this text may NOT go out directly (a sentence), or null when it may: customer data (the privacy net), an amount of money, or an ad action. A refused text is not sent; the run says why and a person decides.
 */
export function directSendRefusal(text: string): string | null {
  const priv = refuseIfPrivate(text);
  if (priv) return priv;
  if (AMOUNT.test(text)) return "الرسالة بتذكر مبلغ — بتحتاج موافقة، ما بتنبعت مباشرة";
  if (AD_ACTION.test(text)) return "الرسالة بتذكر إجراء على الإعلانات — بتحتاج موافقة، ما بتنبعت مباشرة";
  return null;
}
