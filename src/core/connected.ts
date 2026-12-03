/**
 * WHICH CONNECTIONS ARE MADE (LEGO · L14/L18): the systems a piece or a trigger can need, each as «made or not» from what the owner saved in «الإعدادات ← الربط» (the site reads those as environment values). Pure: no value is returned, only whether it is there.
 * A piece that needs a connection that is not made shows «ناقصها ربط» and goes to its fallback.
 */
export type ConnKey = "drive" | "sheets" | "workspace" | "telegram" | "oms" | "n8n" | "web" | "meta";

export const CONN_NAME: Record<ConnKey, string> = {
  drive: "جوجل درايف",
  sheets: "Google Sheets",
  workspace: "الورك سبيس",
  telegram: "تيليجرام",
  oms: "نظام الطلبات",
  n8n: "n8n",
  web: "العناوين المسموحة",
  meta: "ميتا",
};

/**
 * T8 · D161: the ONE sentence a step says when a key is not saved: «ناقص مفتاح: <اسمه> — حطّه من الربط ← <البطاقة>». The key's name is in the owner's words; the card is
 * the title of the card in «الإعدادات ← الربط» (src/core/connections.ts) where he pastes it.
 */
export const KEY_SENTENCE: Record<ConnKey, { key: string; card: string }> = {
  drive: { key: "ملف حساب جوجل", card: "جوجل درايف (Service Account)" },
  sheets: { key: "ملف حساب جوجل", card: "جوجل درايف (Service Account)" },
  workspace: { key: "مفتاح الورك سبيس", card: "Zaki Workspace" },
  telegram: { key: "مفتاح بوت تيليجرام", card: "تيليجرام" },
  oms: { key: "مفتاح نظام الطلبات", card: "الـOMS" },
  n8n: { key: "كلمة توقيع n8n", card: "n8n (تنفيذ الخطوات)" },
  web: { key: "قائمة المواقع المسموحة", card: "الويب — المواقع المسموحة" },
  meta: { key: "مفتاح ميتا", card: "ميتا (System User)" },
};
export const missingKeySentence = (key: string, card: string): string => `ناقص مفتاح: ${key} — حطّه من الربط ← ${card}`;
/** Is this text one of the stops of a step: a key not saved («ناقص مفتاح: …») or a value the owner has not typed («ناقص: …»)? */
export const isMissingText = (t: string | null | undefined): boolean => /^ناقص(?: مفتاح)?:/.test(t ?? "") || /^ناقص مفتاح /.test(t ?? "") || /^ناقصها ربط/.test(t ?? "");

type Env = Record<string, string | undefined>;
const has = (env: Env, ...names: string[]) => names.every((n) => !!env[n]?.trim());

export function connectedFrom(env: Env): Record<ConnKey, boolean> {
  return {
    drive: has(env, "GOOGLE_SERVICE_ACCOUNT_JSON"),
    sheets: has(env, "GOOGLE_SERVICE_ACCOUNT_JSON"),
    workspace: has(env, "WORKSPACE_BASE_URL", "WORKSPACE_API_TOKEN"),
    telegram: has(env, "TELEGRAM_BOT_TOKEN", "TELEGRAM_OWNER_CHAT_ID"),
    oms: has(env, "OMS_BASE_URL", "OMS_TOKEN"),
    n8n: has(env, "N8N_BASE_URL", "N8N_WEBHOOK_SECRET"),
    web: has(env, "STEP_HTTP_ALLOW"),
    meta: has(env, "META_SYSTEM_USER_TOKEN"),
  };
}

export const missingConnection = (key: ConnKey): string => missingKeySentence(KEY_SENTENCE[key].key, KEY_SENTENCE[key].card);
