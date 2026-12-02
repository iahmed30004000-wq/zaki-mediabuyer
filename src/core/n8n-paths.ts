/**
 * THE n8n WEBHOOK NAMES THE SITE MAY CALL (T6 · D151), pure. The owner writes them himself in «الإعدادات ← الربط ← n8n», one per line, and a step may only call a name that is on
 * the list (`resolveTarget`). Same spirit as the web list (D148): strict on purpose, and a value that does not pass is refused with a sentence that names the line and never repeats it.
 * A name is what comes after `/webhook/` in n8n: letters, digits, `_` and `-` (the rule `resolveTarget` already holds), at most 80 characters; nothing like a path, a star or an address.
 */
export const MAX_N8N_PATHS = 40;
const NAME = /^[A-Za-z0-9_-]{1,80}$/;

export type NameChecked = { ok: true; name: string } | { ok: false; error: string };

export function checkWebhookName(raw: string): NameChecked {
  const v = raw.trim();
  if (!v) return { ok: false, error: "سطر فاضي" };
  if (v.includes("*")) return { ok: false, error: "ممنوع النجمة — اكتب اسم رابط n8n كامل" };
  if (/[\/\\:?#@.]/.test(v)) return { ok: false, error: "اكتب الاسم بس (آخر جزء من رابط n8n)، بلا مسار ولا عنوان" };
  if (!NAME.test(v)) return { ok: false, error: "الاسم حروف إنجليزي وأرقام وشرطات بس (لحد 80)" };
  return { ok: true, name: v.toLowerCase() };
}

export type NameListChecked = { ok: true; names: string[] } | { ok: false; error: string };

/** The whole list: lines (or commas, or spaces), each checked, lowercased (the site compares in lower case), duplicates dropped, at most `MAX_N8N_PATHS`. Empty is refused («امسح» removes it). */
export function checkWebhookList(raw: string): NameListChecked {
  const lines = raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return { ok: false, error: "اكتب اسم رابط n8n واحد على الأقل (أو اضغط «امسح»)" };
  const names: string[] = [];
  for (const l of lines) {
    for (const part of l.split(/\s+/).filter(Boolean)) {
      const r = checkWebhookName(part);
      if (!r.ok) return { ok: false, error: `السطر ${lines.indexOf(l) + 1}: ${r.error}` };
      if (!names.includes(r.name)) names.push(r.name);
    }
  }
  if (names.length > MAX_N8N_PATHS) return { ok: false, error: `القائمة طويلة — الحد الأعلى ${MAX_N8N_PATHS}` };
  return { ok: true, names };
}

/** An n8n address: https, the site itself and nothing after it (the site adds `/webhook/<name>` and `/healthz` itself). */
export function checkN8nBase(raw: string): { ok: true; value: string } | { ok: false; error: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, error: "العنوان مش صحيح (اكتبه كامل مع https://)" };
  }
  if (u.protocol !== "https:") return { ok: false, error: "عنوان n8n لازم https" };
  if (u.username || u.password) return { ok: false, error: "العنوان بلا مستخدم أو كلمة سر" };
  if (u.search || u.hash || u.pathname.replace(/\/+$/, "")) return { ok: false, error: "اكتب عنوان n8n بس (الموقع نفسه) — بلا مسار ولا علامات" };
  return { ok: true, value: u.origin };
}
