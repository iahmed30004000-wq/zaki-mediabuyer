/**
 * THE PRIVACY FILTER (spec 11.1): before ANY text goes to ANY model, it is checked here. A text that looks like a
 * key/token or carries a phone number or an e-mail is refused — not cleaned and sent, refused — and the refusal is
 * logged. Customer data must never be put in a prompt in the first place; this is the net under that rule.
 */
export type PrivacyHit = "token" | "phone" | "email";

const PATTERNS: [PrivacyHit, RegExp][] = [
  // Meta access tokens, API keys, bearer strings, JWTs
  ["token", /\bEAA[A-Za-z0-9]{20,}/],
  ["token", /\b(sk|pk|rk)[-_](live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{16,}/i],
  ["token", /\bBearer\s+[A-Za-z0-9._-]{16,}/i],
  ["token", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["token", /\b(gh[pousr]|xox[abp])_[A-Za-z0-9]{20,}/],
  ["token", /\b[A-Fa-f0-9]{40,}\b/],
  // phones: international (+963 / +962 / 00…) and the local Syrian / Jordanian mobile shapes
  ["phone", /(?:\+|00)\s?\d{3}[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4}/],
  ["phone", /\b0?9\d{8}\b/],
  ["phone", /\b0?7[789]\d{7}\b/],
  // a number written with the country code and no plus: 963944123456 · 962791234567
  ["phone", /\b(963|962)\d{8,9}\b/],
  ["email", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
];

/** Arabic-Indic digits count as digits: a phone written ٠٩٤٤… is still a phone. */
function westernDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Spaces, dashes and dots BETWEEN digits are not a break: «0944 123 456» and «0944-123-456» are the number 0944123456. */
const joinDigits = (s: string): string => s.replace(/(?<=\d)[\s.-]+(?=\d)/g, "");

export function privacyHits(text: string): PrivacyHit[] {
  const t = westernDigits(text);
  const joined = joinDigits(t);
  // a phone is looked for in the text as written AND with the separators between its digits taken out; the other kinds only as written
  return [...new Set(PATTERNS.filter(([hit, re]) => re.test(t) || (hit === "phone" && re.test(joined))).map(([hit]) => hit))];
}

export class PrivacyRefusal extends Error {
  constructor(public hits: PrivacyHit[]) {
    super(`refused: the text contains ${hits.join(", ")}`);
  }
}

export function assertClean(texts: string[]): void {
  const hits = [...new Set(texts.flatMap(privacyHits))];
  if (hits.length) throw new PrivacyRefusal(hits);
}

const KEEP_AS_DATE = /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$/;

/**
 * D237 · what leaves the server from Telegram: the same net as above, but cleaning instead of refusing (a chat message is not ours to refuse). Phones, e-mails and key-like strings are replaced by a word;
 * Arabic-Indic digits are written as plain digits first (so a phone typed ٠٩٤٤… is found). A run of eight digits or more (with spaces, dots, dashes or brackets between them) is a phone — a date such as 2026-12-11 is kept.
 * The result never trips `privacyHits`: if anything still does, every run of seven digits or more goes too.
 */
export function maskPrivate(text: string): string {
  let t = westernDigits(text);
  for (const [hit, re] of PATTERNS) {
    if (hit === "phone") continue;
    t = t.replace(new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`), hit === "email" ? "[إيميل]" : "[مفتاح]");
  }
  // a Telegram bot key (`123456789:AAH…`): both halves go, not only the digits
  t = t.replace(/\b\d{6,12}:[A-Za-z0-9_-]{30,}/g, "[مفتاح]");
  t = t.replace(/(?:\+|00)?\d(?:[\s().-]?\d){7,}/g, (m) => (KEEP_AS_DATE.test(m) ? m : "[رقم هاتف]"));
  for (let i = 0; i < 2 && privacyHits(t).length; i++) t = t.replace(/\d{7,}/g, "[رقم هاتف]").replace(/(?:\+|00)\s?\d{3}[\s-]?\d{2,3}[\s-]?\d{3}[\s-]?\d{3,4}/g, "[رقم هاتف]");
  return t;
}
