/**
 * THE MODEL VALUES THE OWNER WRITES ON THE «الربط» SCREEN (T6 · D153), pure: the addresses, names and price of the site's two language models. Nothing here calls a model, and nothing
 * here touches the privacy guard: every message still passes the privacy filter first, the agents that handle names stay on the internal model, and `PRIVACY_MODE=internal_only`
 * still keeps the external one off (src/gateway/privacy.ts and `routeFor` are not changed). These checks only make sure what is typed is an address, a name or a number.
 *
 *   • INTERNAL address — the owner's own model (Ollama / vLLM): `http` or `https`, a name or an address on his own network, no login in it, ends where the OpenAI-style path starts (`/v1`).
 *   • EXTERNAL address — a company's model: `https` only, a real public name (no IP address, nothing internal), no login in it.
 *   • MODEL NAME — a plain identifier: letters, digits, and `. _ : / -` (like `qwen3:4b-instruct-2507-q4_K_M` or `vendor/model-name`), starts with a letter or a digit, no spaces.
 *   • PRICE — USD per 1,000 tokens, a number above 0 and at most 10. It only estimates the cost shown beside an external answer.
 */
import { checkHost } from "./web-hosts";

export type ModelChecked = { ok: true; value: string } | { ok: false; error: string };

const clean = (u: URL): string => u.origin + u.pathname.replace(/\/+$/, "");

function parse(raw: string): URL | null {
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

export function checkInternalModelUrl(raw: string): ModelChecked {
  const u = parse(raw);
  if (!u) return { ok: false, error: "العنوان مش صحيح (اكتبه كامل مع http:// أو https://)" };
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "العنوان لازم يبدأ بـ http:// أو https://" };
  if (u.username || u.password) return { ok: false, error: "العنوان بلا مستخدم أو كلمة سر — المفتاح بخانته" };
  if (u.search || u.hash) return { ok: false, error: "العنوان بلا علامات بآخره" };
  if (!u.hostname) return { ok: false, error: "العنوان مش صحيح" };
  return { ok: true, value: clean(u) };
}

export function checkExternalModelUrl(raw: string): ModelChecked {
  const u = parse(raw);
  if (!u) return { ok: false, error: "العنوان مش صحيح (اكتبه كامل مع https://)" };
  if (u.protocol !== "https:") return { ok: false, error: "العنوان الخارجي لازم https" };
  if (u.username || u.password) return { ok: false, error: "العنوان بلا مستخدم أو كلمة سر — المفتاح بخانته" };
  if (u.search || u.hash) return { ok: false, error: "العنوان بلا علامات بآخره" };
  const h = checkHost(u.hostname);
  if (!h.ok) return { ok: false, error: `العنوان الخارجي لازم اسم موقع عام: ${h.error}` };
  return { ok: true, value: clean(u) };
}

export function checkModelName(raw: string): ModelChecked {
  const v = raw.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,127}$/.test(v) || v.includes("..") || v.includes("//")) return { ok: false, error: "اسم النموذج حروف إنجليزي وأرقام و . _ : / - بس، بلا مسافات" };
  return { ok: true, value: v };
}

export function checkUsdPer1k(raw: string): ModelChecked {
  const v = raw.trim();
  if (!/^\d{1,2}(\.\d{1,6})?$/.test(v)) return { ok: false, error: "اكتب رقم (دولار لكل ألف توكن) مثل 0.002" };
  const n = Number(v);
  if (!(n > 0) || n > 10) return { ok: false, error: "الرقم لازم يكون فوق الصفر وحد أقصاه 10" };
  return { ok: true, value: String(n) };
}
