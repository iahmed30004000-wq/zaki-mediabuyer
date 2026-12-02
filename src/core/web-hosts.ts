/**
 * THE WEB ADDRESSES THE SITE MAY READ FROM (T5 · D148), pure. The owner writes the list himself in «الإعدادات ← الربط ← الويب», one site per line, and nothing outside it is
 * ever called. The rules of what he may write are strict on purpose: https only, the exact host (a sub-site is a different site), no `*` pattern, no IP address, nothing internal.
 * A value that does not pass is refused with a sentence that names the line, never stored half.
 */
import { isIP } from "node:net";

export const MAX_WEB_HOSTS = 40;

/** Names that point inside a network or nowhere real. */
const INTERNAL_SUFFIX = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa|arpa|onion)$/;
/** a host: labels of letters, digits and hyphens, at least two of them, and a last label of letters only (or an `xn--` one) — so an address like 10.0.0.1 or 0x7f.1 can never pass */
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

export type HostChecked = { ok: true; host: string } | { ok: false; error: string };

/** One line: `api.example.com` or `https://api.example.com` (a trailing slash is fine). */
export function checkHost(line: string): HostChecked {
  // the sentences never repeat what was typed (the list function says which line)
  let v = line.trim().toLowerCase();
  if (!v) return { ok: false, error: "سطر فاضي" };
  if (/^http:\/\//.test(v)) return { ok: false, error: `https بس (مش http)` };
  v = v.replace(/^https:\/\//, "").replace(/\/+$/, "");
  if (v.includes("*")) return { ok: false, error: `ممنوع النجمة — اكتب اسم الموقع كامل` };
  if (/[\s/?#@:\\]/.test(v)) return { ok: false, error: `اكتب اسم الموقع بس، بلا مسار ولا منفذ ولا اسم مستخدم` };
  if (isIP(v) || isIP(v.replace(/^\[|\]$/g, ""))) return { ok: false, error: `ممنوع رقم IP — اكتب اسم الموقع` };
  if (INTERNAL_SUFFIX.test(v)) return { ok: false, error: `عنوان داخلي ممنوع` };
  if (!HOST.test(v)) return { ok: false, error: `مش اسم موقع صحيح` };
  // the same name the address parser would use (a lookalike or unicode name becomes its real form)
  let host: string;
  try {
    host = new URL(`https://${v}`).hostname;
  } catch {
    return { ok: false, error: `مش اسم موقع صحيح` };
  }
  if (host !== v) return { ok: false, error: `اكتب اسم الموقع بحروف إنجليزي عادية` };
  return { ok: true, host };
}

export type HostListChecked = { ok: true; hosts: string[] } | { ok: false; error: string };

/** The whole list: lines (or commas, or spaces), each checked, duplicates dropped, at most `MAX_WEB_HOSTS`. An empty list is refused (use «امسح» to remove it). */
export function checkHostList(raw: string): HostListChecked {
  const lines = raw.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return { ok: false, error: "اكتب موقع واحد على الأقل (أو اضغط «امسح»)" };
  const hosts: string[] = [];
  for (const l of lines) {
    // one line may hold a few names separated by spaces (what a person pastes from a sentence)
    for (const part of l.split(/\s+/).filter(Boolean)) {
      const r = checkHost(part);
      if (!r.ok) return { ok: false, error: `السطر ${lines.indexOf(l) + 1}: ${r.error}` };
      if (!hosts.includes(r.host)) hosts.push(r.host);
    }
  }
  if (hosts.length > MAX_WEB_HOSTS) return { ok: false, error: `القائمة طويلة — الحد الأعلى ${MAX_WEB_HOSTS} موقع` };
  return { ok: true, hosts };
}
