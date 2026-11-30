/**
 * WHICH CONNECTIONS ARE MADE (LEGO · L14/L18): the systems a piece or a trigger can need, each as «made or not» from what the owner saved in «الإعدادات ← الربط» (the site reads those as environment values). Pure: no value is returned, only whether it is there.
 * A piece that needs a connection that is not made shows «ناقصها ربط» and goes to its fallback.
 */
export type ConnKey = "drive" | "sheets" | "workspace" | "telegram" | "oms" | "n8n" | "web";

export const CONN_NAME: Record<ConnKey, string> = {
  drive: "جوجل درايف",
  sheets: "Google Sheets",
  workspace: "الورك سبيس",
  telegram: "تيليجرام",
  oms: "نظام الطلبات",
  n8n: "n8n",
  web: "العناوين المسموحة",
};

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
  };
}

export const missingConnection = (key: ConnKey): string => `ناقصها ربط: ${CONN_NAME[key]}`;
