/**
 * A GOOGLE SERVICE-ACCOUNT FILE, checked and read for its public part only (T5 · D149), pure. The file is a secret (it holds a private key): it is sealed when saved and never comes back.
 * What may be shown is the account's email (the address the owner shares his Drive folders with). Every sentence here says what is wrong without repeating anything of the file.
 */
export interface ServiceAccountInfo {
  /** `client_email` — not a secret */
  email: string;
  projectId: string | null;
}

export type ServiceAccountChecked = { ok: true; info: ServiceAccountInfo } | { ok: false; error: string };

const EMAIL = /^[A-Za-z0-9._%+-]{1,100}@[A-Za-z0-9.-]{1,200}\.[A-Za-z]{2,24}$/;

/** The file's text: JSON, or the same JSON in base64 (what a server variable used to hold). */
function parse(raw: string): Record<string, unknown> | null {
  const t = raw.trim();
  try {
    const j = JSON.parse(t.startsWith("{") ? t : Buffer.from(t, "base64").toString("utf8")) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Is this a real service-account file: JSON, `type` service_account, an email, a private key in its own wrapper, and (if it names one) Google's own token address. */
export function inspectServiceAccount(raw: string): ServiceAccountChecked {
  if (!raw.trim()) return { ok: false, error: "ما في ملف Service Account" };
  if (raw.length > 20_000) return { ok: false, error: "الملف كبير — لازم يكون ملف الـService Account نفسه" };
  const j = parse(raw);
  if (!j) return { ok: false, error: "الملف مش JSON صحيح" };
  if (j.type !== "service_account") return { ok: false, error: "هاد مش ملف Service Account من جوجل (النوع غلط)" };
  if (typeof j.client_email !== "string" || !EMAIL.test(j.client_email)) return { ok: false, error: "الملف ما فيه إيميل صحيح للحساب" };
  if (typeof j.private_key !== "string" || !/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+-----END [A-Z ]*PRIVATE KEY-----/.test(j.private_key)) return { ok: false, error: "الملف ما فيه مفتاح خاص صحيح — نزّل ملف جديد من Service accounts" };
  if (j.token_uri !== undefined && j.token_uri !== "https://oauth2.googleapis.com/token") return { ok: false, error: "عنوان التوكن بالملف مش عنوان جوجل" };
  return { ok: true, info: { email: j.client_email, projectId: typeof j.project_id === "string" && j.project_id ? j.project_id : null } };
}

/** Only the email, for showing — null when the file is not usable. */
export const serviceAccountEmail = (raw: string | undefined | null): string | null => {
  const r = inspectServiceAccount(raw ?? "");
  return r.ok ? r.info.email : null;
};
